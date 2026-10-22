import {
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
};

export const MAIN_NAV: NavItem[] = [
  { title: "Dashboard", href: "/", icon: LayoutDashboard, ready: true },
  { title: "Stock", href: "/stock", icon: Package, ready: false },
  { title: "Work orders", href: "/work-orders", icon: ClipboardList, ready: false },
  { title: "Receive stock", href: "/receive", icon: PackagePlus, ready: false },
  { title: "To order", href: "/to-order", icon: ShoppingCart, ready: false },
  { title: "Reports", href: "/reports", icon: ChartColumn, ready: false },
];

export const SETTINGS_NAV: NavItem[] = [
  { title: "Team", href: "/settings/team", icon: Users, ready: true, ownerOnly: true },
];

/** The nav item a path belongs to, for the page heading. */
export function findNavItem(pathname: string): NavItem | undefined {
  return [...MAIN_NAV, ...SETTINGS_NAV]
    .filter((item) => (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
