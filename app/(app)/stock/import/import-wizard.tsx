"use client";

import { CircleAlert, FileSpreadsheet, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQty, metresHint } from "@/lib/format";
import { buildPreview, type Preview, type PreviewRow } from "@/lib/products/import-file";
import { cn } from "@/lib/utils";
import { importProducts } from "../actions";

async function readTable(file: File): Promise<unknown[][]> {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "csv") {
    const { data } = Papa.parse<string[]>(await file.text(), { skipEmptyLines: "greedy" });
    return data;
  }
  if (extension === "xlsx") {
    const { readSheet } = await import("read-excel-file/browser");
    return (await readSheet(file)) as unknown[][];
  }
  throw new Error(
    extension === "xls"
      ? "Old .xls files can't be read. In Excel, choose File → Save As → Excel Workbook (.xlsx) and try again."
      : "Choose an Excel (.xlsx) or CSV file.",
  );
}

const STATUS_BADGE: Record<PreviewRow["status"], { label: string; className: string }> = {
  ready: { label: "Ready", className: "bg-success/12 text-success" },
  exists: { label: "Skipped", className: "bg-muted text-muted-foreground" },
  duplicate: { label: "Skipped", className: "bg-muted text-muted-foreground" },
  invalid: { label: "Needs fixing", className: "bg-destructive/10 text-destructive" },
};

export function ImportWizard({ existingKeys }: { existingKeys: string[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    setPreview(null);
    setFileName(file.name);
    try {
      const table = await readTable(file);
      setPreview(buildPreview(table as Parameters<typeof buildPreview>[0], new Set(existingKeys)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that file.");
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  function runImport() {
    if (!preview?.ready.length) return;
    startTransition(async () => {
      const result = await importProducts(preview.ready);
      if (!result.ok) return setError(result.error);
      toast.success(`${result.data.count} products imported with their opening stock.`);
      router.push("/stock");
    });
  }

  const counts = preview
    ? {
        ready: preview.rows.filter((r) => r.status === "ready").length,
        skipped: preview.rows.filter((r) => r.status === "exists" || r.status === "duplicate").length,
        invalid: preview.rows.filter((r) => r.status === "invalid").length,
      }
    : null;

  return (
    <div className="flex flex-col gap-4">
      <input
        ref={input}
        type="file"
        accept=".xlsx,.csv"
        className="sr-only"
        onChange={(event) => void choose(event.target.files?.[0])}
        aria-label="Choose a product list file"
      />

      {!preview && (
        <Card
          className="items-center gap-3 border-2 border-dashed px-6 py-14 text-center ring-0"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void choose(event.dataTransfer.files[0]);
          }}
        >
          <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <FileSpreadsheet className="size-6" aria-hidden />
          </div>
          <div>
            <p className="font-medium">Drop your product list here</p>
            <p className="text-sm text-muted-foreground">Excel (.xlsx) or CSV. Nothing is saved until you confirm.</p>
          </div>
          <Button onClick={() => input.current?.click()}>
            <Upload aria-hidden /> Choose file
          </Button>
        </Card>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{error}</p>
        </div>
      )}

      {preview && preview.missingColumns.length > 0 && (
        <Card className="gap-2 px-5 py-5">
          <p className="font-medium">{fileName} is missing some columns</p>
          <p className="text-sm text-muted-foreground">
            Couldn&apos;t find: <strong className="text-foreground">{preview.missingColumns.join(", ")}</strong>. Add
            those column headings in the first row (see the template) and choose the file again.
          </p>
          <div>
            <Button variant="outline" onClick={() => input.current?.click()}>
              Choose another file
            </Button>
          </div>
        </Card>
      )}

      {preview && counts && preview.missingColumns.length === 0 && (
        <>
          <Card className="flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">{fileName}</p>
              <p className="text-sm text-muted-foreground">
                <span className="text-success">{counts.ready} ready to import</span>
                {counts.skipped > 0 && <> · {counts.skipped} skipped</>}
                {counts.invalid > 0 && <span className="text-destructive"> · {counts.invalid} need fixing</span>}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => input.current?.click()} disabled={pending}>
                Choose another file
              </Button>
              <Button onClick={runImport} disabled={pending || counts.ready === 0}>
                {pending ? "Importing…" : `Import ${counts.ready} products`}
              </Button>
            </div>
          </Card>

          {counts.invalid > 0 && (
            <p className="text-sm text-muted-foreground">
              Rows that need fixing won&apos;t be imported. You can import the ready rows now and fix the rest in the file
              later.
            </p>
          )}

          <Card className="gap-0 py-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-14 pl-4">Row</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead className="hidden sm:table-cell">Category</TableHead>
                  <TableHead className="text-right">In stock</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Alert at</TableHead>
                  <TableHead className="pr-4">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.rows.map((r) => (
                  <TableRow key={r.line} className={cn(r.status === "invalid" && "bg-destructive/5")}>
                    <TableCell className="pl-4 align-top text-muted-foreground tabular-nums">{r.line}</TableCell>
                    <TableCell className="max-w-0 align-top whitespace-normal">
                      <p className="font-medium">{r.name}</p>
                      {r.problems.length > 0 && <p className="text-xs text-destructive">{r.problems.join(" · ")}</p>}
                      {r.note && <p className="text-xs text-muted-foreground">{r.note}</p>}
                    </TableCell>
                    <TableCell className="hidden align-top sm:table-cell">{r.row?.category}</TableCell>
                    <TableCell className="text-right align-top tabular-nums">
                      {r.row && (
                        <>
                          {formatQty(r.row.opening_qty, r.row.unit)}
                          {metresHint(r.row.opening_qty, r.row.unit) && (
                            <span className="block text-xs text-muted-foreground">
                              {metresHint(r.row.opening_qty, r.row.unit)}
                            </span>
                          )}
                        </>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right align-top text-muted-foreground tabular-nums md:table-cell">
                      {r.row && formatQty(r.row.min_level, r.row.unit)}
                    </TableCell>
                    <TableCell className="pr-4 align-top">
                      <Badge variant="secondary" className={STATUS_BADGE[r.status].className}>
                        {STATUS_BADGE[r.status].label}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}
