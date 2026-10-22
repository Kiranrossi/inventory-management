"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import type { Member } from "@/lib/auth/member";
import { MAIN_NAV, type NavCounts, type NavItem, SETTINGS_NAV } from "./nav";
import { UserMenu } from "./user-menu";

export function AppSidebar({ member, counts }: { member: Member; counts: NavCounts }) {
  const settings = SETTINGS_NAV.filter((item) => !item.ownerOnly || member.role === "owner");

  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-4">
        <BrandMark />
      </SidebarHeader>
      <SidebarContent>
        <NavGroup items={MAIN_NAV} counts={counts} />
        {settings.length > 0 && <NavGroup label="Settings" items={settings} counts={counts} />}
      </SidebarContent>
      <SidebarFooter>
        <UserMenu member={member} />
      </SidebarFooter>
    </Sidebar>
  );
}

function NavGroup({ label, items, counts }: { label?: string; items: NavItem[]; counts: NavCounts }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  return (
    <SidebarGroup>
      {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const content = (
              <>
                <item.icon aria-hidden />
                <span>{item.title}</span>
                {item.badge && counts[item.badge] > 0 && (
                  <span
                    className="ml-auto rounded-full bg-warning/15 px-1.5 text-xs font-medium tabular-nums text-warning"
                    aria-label={`${counts[item.badge]} waiting`}
                  >
                    {counts[item.badge]}
                  </span>
                )}
                {!item.ready && (
                  <Badge variant="outline" className="ml-auto text-[10px] text-muted-foreground">
                    Soon
                  </Badge>
                )}
              </>
            );
            return (
              <SidebarMenuItem key={item.href}>
                {item.ready ? (
                  <SidebarMenuButton
                    isActive={active}
                    render={<Link href={item.href} onClick={() => setOpenMobile(false)} />}
                  >
                    {content}
                  </SidebarMenuButton>
                ) : (
                  <SidebarMenuButton disabled aria-disabled className="opacity-60">
                    {content}
                  </SidebarMenuButton>
                )}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
