import { cookies } from "next/headers";
import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { requireMember } from "@/lib/auth/member";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const member = await requireMember();
  // Remember whether the sidebar was collapsed (set by the sidebar component).
  const sidebarOpen = (await cookies()).get("sidebar_state")?.value !== "false";

  const supabase = await createClient();
  const [toOrder, drafts] = await Promise.all([
    supabase.from("product_overview").select("id", { count: "exact", head: true }).eq("is_active", true).neq("stock_status", "ok"),
    supabase.from("work_orders").select("id", { count: "exact", head: true }).eq("status", "draft"),
  ]);
  const counts = { toOrder: toOrder.count ?? 0, drafts: drafts.count ?? 0 };

  return (
    <SidebarProvider defaultOpen={sidebarOpen}>
      <AppSidebar member={member} counts={counts} />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur md:hidden">
          <SidebarTrigger aria-label="Open menu" />
          <Separator orientation="vertical" className="h-5" />
          <span className="text-sm font-semibold">Modulr Stock</span>
        </header>
        <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
