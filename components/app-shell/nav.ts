import {
  Bell,
  ClipboardList,
  LayoutDashboard,
  type LucideIcon,
  Package,
  PackagePlus,
  ShoppingCart,
  ChartColumn,
  Users,
} from "lucide-react";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Sections still being built show as "Soon" and can't be opened. */
  ready: boolean;
  ownerOnly?: boolean;
  /** Which count, if any, shows as a small badge next to the title. */
  badge?: keyof NavCounts;
};

export type NavCounts = { toOrder: number; drafts: number };

export const MAIN_NAV: NavItem[] = [
  { title: "Dashboard", href: "/", icon: LayoutDashboard, ready: true },
  { title: "Stock", href: "/stock", icon: Package, ready: true },
  { title: "Work orders", href: "/work-orders", icon: ClipboardList, ready: true, badge: "drafts" },
  { title: "Receive stock", href: "/receive", icon: PackagePlus, ready: true },
  { title: "To order", href: "/to-order", icon: ShoppingCart, ready: true, badge: "toOrder" },
  { title: "Reports", href: "/reports", icon: ChartColumn, ready: false },
];

export const SETTINGS_NAV: NavItem[] = [
  { title: "Team", href: "/settings/team", icon: Users, ready: true, ownerOnly: true },
  { title: "Notifications", href: "/settings/notifications", icon: Bell, ready: true, ownerOnly: true },
];

/** The nav item a path belongs to, for the page heading. */
export function findNavItem(pathname: string): NavItem | undefined {
  return [...MAIN_NAV, ...SETTINGS_NAV]
    .filter((item) => (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
