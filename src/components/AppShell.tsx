"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { BookOpen, Database, FolderKanban, Layers, LogOut, ShieldCheck } from "lucide-react";
import { getFirebaseAuth, isFirebaseClientConfigured } from "@/lib/firebase-client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "cn";

export interface AppUser {
  uid: string;
  email: string;
  name: string;
  photoURL?: string;
  role: "coder" | "pi" | "admin" | "pending";
  coderSlot: "coder1" | "coder2" | "coder3" | null;
}

interface AppShellProps {
  user: AppUser;
  children: React.ReactNode;
}

const SLOT_LABELS: Record<string, string> = {
  coder1: "Coder 1",
  coder2: "Coder 2",
  coder3: "Coder 3",
};

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const navItems = [
    { href: "/", label: "Themes", icon: Layers, match: (p: string) => p === "/" || p.startsWith("/themes") },
    { href: "/dataset", label: "Dataset", icon: Database, match: (p: string) => p.startsWith("/dataset") },
    ...(user.role === "coder"
      ? [{ href: "/codes", label: "Human Codes", icon: FolderKanban, match: (p: string) => p.startsWith("/codes") }]
      : []),
    { href: "/methodology", label: "Methodology", icon: BookOpen, match: (p: string) => p.startsWith("/methodology") },
    ...(user.role === "admin" || user.role === "pi"
      ? [
          {
            href: "/admin",
            label: user.role === "pi" ? "PI Overview" : "Admin",
            icon: ShieldCheck,
            match: (p: string) => p.startsWith("/admin"),
          },
        ]
      : []),
  ];

  async function handleLogout() {
    if (isFirebaseClientConfigured()) {
      try {
        await signOut(getFirebaseAuth());
      } catch {
        // Ignore client sign-out errors and clear server session
      }
    }
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
    window.location.href = "/";
  }

  const badgeLabel =
    user.role === "admin"
      ? "Admin"
      : user.role === "pi"
      ? "Principal Investigator"
      : user.coderSlot
      ? SLOT_LABELS[user.coderSlot] ?? user.coderSlot
      : "Pending";

  return (
    <div className="min-h-screen flex flex-col bg-muted/20">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground text-xs font-bold">
                TR
              </span>
              <span className="hidden sm:inline">Theme Review</span>
            </Link>

            {user.role !== "pending" && (
              <nav className="flex items-center gap-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = item.match(pathname);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                        active
                          ? "bg-secondary text-foreground"
                          : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 text-sm">
              <span className="font-medium">{user.name}</span>
              <Badge variant={user.role === "admin" ? "default" : "secondary"}>
                {badgeLabel}
              </Badge>
            </div>
            <Button variant="ghost" size="sm" onClick={handleLogout} className="gap-1.5 text-muted-foreground">
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>
    </div>
  );
}
