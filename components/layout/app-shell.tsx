"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { CircleDot, Lock, LogOut, Menu, X } from "lucide-react";
import { can } from "@/lib/auth/permissions";
import { cn, titleCase } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NAV_ITEMS } from "./nav";
import { useSession } from "./session-provider";

export function AppShell({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const items = NAV_ITEMS.filter((i) => can(session.role, i.permission));
  // UI guard mirrors the server-side checks enforced by every API route.
  const section = NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  const allowed = !section || can(session.role, section.permission);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const navList = (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2 scrollbar-thin">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  const brand = (
    <div className="flex items-center gap-3 px-5 py-5">
      {session.club.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={session.club.logoUrl} alt="" className="h-9 w-9 rounded-lg object-cover" />
      ) : (
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 ring-1 ring-primary/30"><CircleDot className="h-5 w-5 text-primary" /></div>
      )}
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold">{session.club.name}</div>
        <div className="text-xs text-muted-foreground">Club Manager</div>
      </div>
    </div>
  );

  const userBox = (
    <div className="border-t p-3">
      <div className="flex items-center gap-3 rounded-lg px-2 py-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-xs font-semibold uppercase">{(session.fullName || session.email || "?").slice(0, 2)}</div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{session.fullName || session.email}</div>
          <div className="text-xs text-muted-foreground">{titleCase(session.role)}</div>
        </div>
        <Button variant="ghost" size="icon" onClick={logout} title="Sign out"><LogOut /></Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r bg-card/50 backdrop-blur lg:flex">
        {brand}
        {navList}
        {userBox}
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col border-r bg-card">
            <div className="flex items-center justify-between pr-3">{brand}<Button variant="ghost" size="icon" onClick={() => setOpen(false)}><X /></Button></div>
            {navList}
            {userBox}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur lg:hidden">
          <Button variant="ghost" size="icon" onClick={() => setOpen(true)}><Menu /></Button>
          <span className="truncate font-semibold">{session.club.name}</span>
        </header>
        <main className="flex-1 px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10">
          {allowed ? children : (
            <div className="flex flex-col items-center gap-2 py-24 text-center text-muted-foreground"><Lock className="h-8 w-8" /><p>You don&apos;t have access to this section.</p></div>
          )}
        </main>
        {/* Mobile bottom navigation */}
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-card/95 backdrop-blur lg:hidden">
          {items.filter((i) => i.mobile).slice(0, 4).map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link key={item.href} href={item.href} className={cn("flex flex-col items-center gap-1 py-2.5 text-[11px]", active ? "text-primary" : "text-muted-foreground")}>
                <item.icon className="h-5 w-5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
