import { CircleCheck, CircleMinus, Package, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth/member";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

type StockStatus = "ok" | "low" | "out" | "negative";

export default async function DashboardPage() {
  const member = await requireMember();
  const supabase = await createClient();

  const [{ data: products, error }, { count: pendingCount }] = await Promise.all([
    supabase.from("product_overview").select("stock_status").eq("is_active", true),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_active", false),
  ]);
  if (error) throw new Error(`Could not load stock summary: ${error.message}`);

  const counts: Record<StockStatus, number> = { ok: 0, low: 0, out: 0, negative: 0 };
  for (const row of products ?? []) counts[row.stock_status as StockStatus] += 1;
  const total = products?.length ?? 0;

  const tiles = [
    { label: "Products tracked", value: total, icon: Package, tone: "text-primary bg-primary/10" },
    { label: "Running low", value: counts.low, icon: TriangleAlert, tone: "text-warning bg-warning/15" },
    { label: "Out of stock", value: counts.out, icon: CircleMinus, tone: "text-destructive bg-destructive/10" },
    {
      label: "Below zero, needs a recount",
      value: counts.negative,
      icon: TriangleAlert,
      tone: "text-destructive bg-destructive/10",
    },
  ];

  return (
    <>
      <PageHeader
        title={`Hello, ${member.fullName.split(" ")[0]}`}
        description="Here's where your stock stands right now."
      />

      {member.role === "owner" && (pendingCount ?? 0) > 0 && (
        <Link
          href="/settings/team"
          className="mb-6 flex items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm hover:bg-warning/15"
        >
          <TriangleAlert className="size-4 text-warning" aria-hidden />
          <span>
            <strong>{pendingCount}</strong> {pendingCount === 1 ? "person is" : "people are"} waiting for you to
            approve their account.
          </span>
          <span className="ml-auto font-medium text-primary">Review</span>
        </Link>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <Card key={tile.label} size="sm">
            <CardContent className="flex items-center gap-4">
              <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", tile.tone)}>
                <tile.icon className="size-5" aria-hidden />
              </div>
              <div>
                <p className="text-2xl font-semibold tabular-nums">{tile.value}</p>
                <p className="text-sm text-muted-foreground">{tile.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {total === 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Getting started</CardTitle>
            <CardDescription>The app is set up and secure. Here&apos;s what comes next.</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3 text-sm">
              {[
                { done: true, text: "Sign in and team approval" },
                { done: false, text: "Add your products and opening stock (import from Excel)" },
                { done: false, text: "Upload Infurnia work orders and deduct stock" },
                { done: false, text: "Receive stock from suppliers and get low-stock alerts" },
              ].map((step) => (
                <li key={step.text} className="flex items-center gap-3">
                  {step.done ? (
                    <CircleCheck className="size-5 text-success" aria-label="Done" />
                  ) : (
                    <span className="size-5 rounded-full border-2 border-dashed border-muted-foreground/40" aria-label="To do" />
                  )}
                  <span className={step.done ? "text-muted-foreground line-through" : ""}>{step.text}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </>
  );
}
