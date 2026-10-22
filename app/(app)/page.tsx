import {
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleMinus,
  ClipboardList,
  Package,
  PackagePlus,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth/member";
import { formatQty, formatRelative } from "@/lib/format";
import { listProducts } from "@/lib/products/queries";
import { periodDays, periodStart } from "@/lib/reports/period";
import { usageByProduct } from "@/lib/reports/queries";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { workOrderLabel } from "@/lib/work-orders/label";

export const metadata: Metadata = { title: "Dashboard" };

type Activity = { at: string; href: string; icon: typeof Package; tone: string; title: string; detail: string };

const one = <T,>(value: unknown): T | null => ((Array.isArray(value) ? value[0] : value) as T | undefined) ?? null;

export default async function DashboardPage() {
  const member = await requireMember();
  const supabase = await createClient();

  const [products, usage, pending, draftCount, recentOrders, recentReceipts] = await Promise.all([
    listProducts(),
    usageByProduct(periodStart("30d"), periodDays("30d")),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_active", false),
    supabase.from("work_orders").select("id", { count: "exact", head: true }).eq("status", "draft"),
    supabase
      .from("work_orders")
      .select("id, wo_number, name, status, created_at, confirmed_at, reversed_at, creator:profiles!work_orders_created_by_fkey(full_name)")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("receipts")
      .select("id, created_at, invoice_no, suppliers(name), profiles(full_name), receipt_lines(count)")
      .order("created_at", { ascending: false })
      .limit(6),
  ]);

  const active = products.filter((p) => p.isActive);
  const low = active.filter((p) => p.status === "low").length;
  const out = active.filter((p) => p.status === "out" || p.status === "negative").length;

  // Running out soonest: at the last 30 days' pace, plus anything already low.
  const soonest = usage
    .filter((p) => (p.daysLeft !== null && p.daysLeft <= 30) || p.status !== "ok")
    .sort((a, b) => (a.daysLeft ?? (a.status === "ok" ? 999 : 500)) - (b.daysLeft ?? (b.status === "ok" ? 999 : 500)))
    .slice(0, 6);

  const activity: Activity[] = [
    ...(recentOrders.data ?? []).map((w) => {
      const label = workOrderLabel(w.wo_number, w.name);
      const by = one<{ full_name: string }>(w.creator)?.full_name ?? "Someone";
      if (w.status === "confirmed")
        return { at: w.confirmed_at!, href: `/work-orders/${w.id}`, icon: CircleCheck, tone: "text-success", title: `Stock deducted for ${label}`, detail: "" };
      if (w.status === "reversed")
        return { at: w.reversed_at!, href: `/work-orders/${w.id}`, icon: Undo2, tone: "text-muted-foreground", title: `${label} reversed`, detail: "Stock put back" };
      return { at: w.created_at, href: `/work-orders/${w.id}`, icon: ClipboardList, tone: "text-warning", title: `${label} uploaded`, detail: `by ${by}, waiting for review` };
    }),
    ...(recentReceipts.data ?? []).map((r) => {
      const supplier = one<{ name: string }>(r.suppliers)?.name;
      const items = one<{ count: number }>(r.receipt_lines)?.count ?? 0;
      return {
        at: r.created_at,
        href: `/receive/${r.id}`,
        icon: PackagePlus,
        tone: "text-primary",
        title: `Delivery received${supplier ? ` from ${supplier}` : ""}`,
        detail: `${items} ${items === 1 ? "item" : "items"}, by ${one<{ full_name: string }>(r.profiles)?.full_name ?? "someone"}`,
      };
    }),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);

  const tiles = [
    { label: "Products", value: active.length, icon: Package, tone: "text-primary bg-primary/10", href: "/stock" },
    { label: "Running low", value: low, icon: TriangleAlert, tone: "text-warning bg-warning/15", href: "/to-order" },
    { label: "Out or below zero", value: out, icon: CircleMinus, tone: "text-destructive bg-destructive/10", href: "/to-order" },
    { label: "Waiting for review", value: draftCount.count ?? 0, icon: ClipboardList, tone: "text-warning bg-warning/15", href: "/work-orders" },
  ];

  return (
    <>
      <PageHeader title={`Hello, ${member.fullName.split(" ")[0]}`} description="Here's where your stock stands right now." />

      {member.role === "owner" && (pending.count ?? 0) > 0 && (
        <Link
          href="/settings/team"
          className="mb-6 flex items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm hover:bg-warning/15"
        >
          <TriangleAlert className="size-4 text-warning" aria-hidden />
          <span>
            <strong>{pending.count}</strong> {pending.count === 1 ? "person is" : "people are"} waiting for you to approve their account.
          </span>
          <span className="ml-auto font-medium text-primary">Review</span>
        </Link>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <Link key={tile.label} href={tile.href} className="group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Card size="sm" className="transition-colors group-hover:bg-muted/40">
              <CardContent className="flex items-center gap-4">
                <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", tile.tone)}>
                  <tile.icon className="size-5" aria-hidden />
                </div>
                <div>
                  <p className="text-2xl font-semibold">{tile.value}</p>
                  <p className="text-sm text-muted-foreground">{tile.label}</p>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {active.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Getting started</CardTitle>
            <CardDescription>Add your products first: import your list from Excel, or add them one by one.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/stock" className="font-medium text-primary hover:underline">
              Go to Stock
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="gap-0 py-0">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold">Running out soonest</h2>
                <p className="text-xs text-muted-foreground">At the pace of the last 30 days</p>
              </div>
              <Link href="/to-order" className="text-sm font-medium text-primary hover:underline">
                To order
              </Link>
            </div>
            {soonest.length === 0 ? (
              <p className="flex items-center gap-2 px-4 py-8 text-sm text-muted-foreground">
                <CircleCheck className="size-4 text-success" aria-hidden /> Nothing is expected to run out in the next 30 days.
              </p>
            ) : (
              <ul className="divide-y">
                {soonest.map((p) => (
                  <li key={p.id}>
                    <Link href={`/stock/${p.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted/40">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="text-xs text-muted-foreground">{formatQty(p.onHand, p.unit)} in stock</span>
                      </span>
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1 text-xs font-medium",
                          p.daysLeft !== null && p.daysLeft <= 7 ? "text-destructive" : "text-warning",
                        )}
                      >
                        {p.daysLeft !== null && p.daysLeft <= 7 ? <CircleAlert className="size-3.5" aria-hidden /> : <TriangleAlert className="size-3.5" aria-hidden />}
                        {p.daysLeft === null ? "Below alert level" : p.daysLeft === 0 ? "Out now" : `~${p.daysLeft} days left`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="gap-0 py-0">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="text-sm font-semibold">Recent activity</h2>
              <Link href="/reports" className="text-sm font-medium text-primary hover:underline">
                Reports
              </Link>
            </div>
            {activity.length === 0 ? (
              <p className="px-4 py-8 text-sm text-muted-foreground">No work orders or deliveries yet.</p>
            ) : (
              <ul className="divide-y">
                {activity.map((a) => (
                  <li key={a.href + a.at}>
                    <Link href={a.href} className="flex items-start gap-3 px-4 py-2.5 text-sm hover:bg-muted/40">
                      <a.icon className={cn("mt-0.5 size-4 shrink-0", a.tone)} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{a.title}</span>
                        {a.detail && <span className="block text-xs text-muted-foreground">{a.detail}</span>}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(a.at)}</span>
                      <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
