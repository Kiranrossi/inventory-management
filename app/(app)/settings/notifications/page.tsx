import { CircleAlert, CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireOwner } from "@/lib/auth/member";
import { formatDateTime } from "@/lib/format";
import { emailConfigured } from "@/lib/notifications/email";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { SendNowButton } from "./send-now-button";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  await requireOwner();
  const supabase = await createClient();
  const [{ data: owners }, { data: log }] = await Promise.all([
    supabase.from("profiles").select("email").eq("role", "owner").eq("is_active", true),
    supabase.from("notification_log").select("id, kind, sent_at, recipients, product_ids, error").order("sent_at", { ascending: false }).limit(10),
  ]);

  const checks = [
    { ok: emailConfigured(), label: "Email service connected", missing: "Add RESEND_API_KEY on the server (free Resend account)." },
    { ok: Boolean(process.env.SUPABASE_SECRET_KEY), label: "Background access to stock", missing: "Add SUPABASE_SECRET_KEY on the server." },
    {
      ok: Boolean(process.env.CRON_SECRET),
      label: "Daily check scheduled",
      missing: "Starts once the app is online (Vercel runs it every morning at 9:00).",
    },
  ];
  const ready = checks[0].ok && checks[1].ok;

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Owners get an email when a product runs low: on the morning it first happens, then once a week while it stays low."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Low-stock email</CardTitle>
            <CardDescription>
              Sent to every active owner: {(owners ?? []).map((o) => o.email).join(", ") || "nobody yet"}. On the email
              service&apos;s free plan, only the address the email account was created with receives it.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="space-y-2 text-sm">
              {checks.map((check) => (
                <li key={check.label} className="flex items-start gap-2.5">
                  {check.ok ? (
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  ) : (
                    <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  )}
                  <span>
                    {check.label}
                    {!check.ok && <span className="block text-muted-foreground">{check.missing}</span>}
                  </span>
                </li>
              ))}
            </ul>
            <SendNowButton disabled={!ready} />
          </CardContent>
        </Card>

        <Card className="gap-0 py-0">
          <div className="border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Recent emails</h2>
          </div>
          {!log?.length ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">No emails sent yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">When</TableHead>
                  <TableHead className="text-right">Items</TableHead>
                  <TableHead className="pr-4">Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {log.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="pl-4 text-muted-foreground">
                      {formatDateTime(entry.sent_at)}
                      {entry.kind === "test" && <span className="block text-xs">Sent by hand</span>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{(entry.product_ids as number[]).length}</TableCell>
                    <TableCell className={cn("max-w-0 pr-4 whitespace-normal", entry.error ? "text-destructive" : "text-success")}>
                      {entry.error ?? "Sent"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
