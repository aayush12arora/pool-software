import { BarChart3, CalendarClock, ClipboardList, Coffee, Gauge, History, LayoutGrid, Package, Receipt, Settings, ShieldCheck, Users, Wallet } from "lucide-react";
import type { Permission } from "@/lib/auth/permissions";

export const NAV_ITEMS: { href: string; label: string; icon: typeof Gauge; permission: Permission; mobile?: boolean }[] = [
  { href: "/dashboard", label: "Dashboard", icon: Gauge, permission: "dashboard.view", mobile: true },
  { href: "/equipment", label: "Live Floor", icon: LayoutGrid, permission: "equipment.view", mobile: true },
  { href: "/pos", label: "F&B POS", icon: Coffee, permission: "orders.manage", mobile: true },
  { href: "/invoices", label: "Invoices", icon: Receipt, permission: "invoices.view", mobile: true },
  { href: "/customers", label: "Customers", icon: Users, permission: "customers.view" },
  { href: "/dues", label: "Udhaar / Dues", icon: Wallet, permission: "ledger.view" },
  { href: "/reservations", label: "Reservations", icon: CalendarClock, permission: "reservations.manage" },
  { href: "/sessions", label: "Session History", icon: History, permission: "sessions.view" },
  { href: "/products", label: "Products & Stock", icon: Package, permission: "products.view" },
  { href: "/reports", label: "Reports", icon: BarChart3, permission: "reports.view" },
  { href: "/staff", label: "Staff", icon: ShieldCheck, permission: "staff.manage" },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings.view" },
  { href: "/audit", label: "Audit Log", icon: ClipboardList, permission: "audit.view" },
];
