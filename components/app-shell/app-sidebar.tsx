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
import { MAIN_NAV, type NavItem, SETTINGS_NAV } from "./nav";
import { UserMenu } from "./user-menu";

export function AppSidebar({ member }: { member: Member }) {
  const settings = SETTINGS_NAV.filter((item) => !item.ownerOnly || member.role === "owner");

  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-4">
        <BrandMark />
      </SidebarHeader>
      <SidebarContent>
        <NavGroup items={MAIN_NAV} />
        {settings.length > 0 && <NavGroup label="Settings" items={settings} />}
      </SidebarContent>
      <SidebarFooter>
        <UserMenu member={member} />
      </SidebarFooter>
    </Sidebar>
  );
}

function NavGroup({ label, items }: { label?: string; items: NavItem[] }) {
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
