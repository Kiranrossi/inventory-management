import { CircleAlert, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell/page-header";
import { ColumnChart } from "@/components/charts/column-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireMember } from "@/lib/auth/member";
import { formatNumber, formatQty, metresHint } from "@/lib/format";
import { PERIODS, type PeriodKey, parsePeriod } from "@/lib/reports/period";
import { getReport, type ProductUsage } from "@/lib/reports/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };

const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Soonest to run out first; products not used in the period at the bottom. */
function sortForAttention(a: ProductUsage, b: ProductUsage): number {
  if (a.daysLeft !== null && b.daysLeft !== null) return a.daysLeft - b.daysLeft;
  if (a.daysLeft !== null) return -1;
  if (b.daysLeft !== null) return 1;
  return a.categorySort - b.categorySort || byName.compare(a.name, b.name);
}

function DaysLeft({ days }: { days: number | null }) {
  if (days === null) return <span className="text-muted-foreground">Not used</span>;
  if (days <= 7) {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-destructive">
        <CircleAlert className="size-3.5" aria-hidden /> {days === 0 ? "Out now" : `${days} days`}
      </span>
    );
  }
  if (days <= 21) {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-warning">
        <TriangleAlert className="size-3.5" aria-hidden /> {days} days
      </span>
    );
  }
  return <span className="tabular-nums">{days > 365 ? "Over a year" : `${days} days`}</span>;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card size="sm">
      <CardContent className="space-y-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold">{value}</p>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  );
}

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  await requireMember();
  const period: PeriodKey = parsePeriod((await searchParams).period);
  const report = await getReport(period);
  const per = PERIODS[period].bucket === "month" ? "month" : "week";
  const labels = report.buckets.map((b) => b.label);
  const products = [...report.products].sort(sortForAttention);

  return (
    <>
      <PageHeader title="Reports" description="What was used, when, and how long the current stock will last at that rate." />

      <nav aria-label="Period" className="mb-6 flex flex-wrap gap-1.5">
        {(Object.keys(PERIODS) as PeriodKey[]).map((key) => (
          <Link
            key={key}
            href={`/reports?period=${key}`}
            aria-current={key === period ? "page" : undefined}
            className={cn(
              "inline-flex h-8 items-center rounded-full border px-3 text-sm transition-colors",
              key === period
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {PERIODS[key].label}
          </Link>
        ))}
      </nav>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Work orders deducted" value={formatNumber(report.totals.workOrders)} />
        <Stat label="Deliveries received" value={formatNumber(report.totals.deliveries)} />
        <Stat label="Sheets used" value={formatNumber(report.totals.sheets)} note="Core and finish boards" />
        <Stat label="Edge band used" value={`${formatNumber(report.totals.metres)} m`} note="All lengths stocked in mm" />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Sheets used per {per}</CardTitle>
            <CardDescription>Boards taken by confirmed work orders.</CardDescription>
          </CardHeader>
          <CardContent>
            <ColumnChart labels={labels} series={report.sheets} unit="sheets" description={`Sheets used per ${per}, by category`} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Edge band used per {per}</CardTitle>
            <CardDescription>In metres, including other materials stocked by length.</CardDescription>
          </CardHeader>
          <CardContent>
            <ColumnChart labels={labels} series={report.lengths} unit="m" description={`Metres used per ${per}, by category`} />
          </CardContent>
        </Card>
      </div>

      <Card className="gap-0 py-0">
        <div className="border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Usage by product</h2>
          <p className="text-xs text-muted-foreground">
            Days left = what&apos;s in stock now ÷ the average daily use in this period. Soonest to run out first.
          </p>
        </div>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Product</TableHead>
              <TableHead className="text-right">Used</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Work orders</TableHead>
              <TableHead className="hidden text-right md:table-cell">In stock</TableHead>
              <TableHead className="pr-4 text-right">Days left</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.map((p) => (
              <TableRow key={p.id} className={cn(p.used === 0 && "text-muted-foreground")}>
                <TableCell className="max-w-0 pl-4 whitespace-normal">
                  <Link href={`/stock/${p.id}`} className="font-medium text-foreground hover:underline">
                    {p.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">{p.categoryName}</p>
                </TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  {p.used === 0 ? "-" : formatQty(p.used, p.unit)}
                  {p.used > 0 && metresHint(p.used, p.unit) && (
                    <span className="block text-xs text-muted-foreground">{metresHint(p.used, p.unit)}</span>
                  )}
                </TableCell>
                <TableCell className="hidden text-right align-top tabular-nums sm:table-cell">{p.workOrders || "-"}</TableCell>
                <TableCell className="hidden text-right align-top tabular-nums md:table-cell">{formatQty(p.onHand, p.unit)}</TableCell>
                <TableCell className="pr-4 text-right align-top">
                  <DaysLeft days={p.daysLeft} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
