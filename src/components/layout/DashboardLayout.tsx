import { ReactNode } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { GlobalSearch } from "@/components/search/GlobalSearch";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";

interface DashboardLayoutProps {
  children: ReactNode;
  role: "admin" | "professor" | "student";
  userName?: string;
}

export function DashboardLayout({ children, role, userName }: DashboardLayoutProps) {
  const { profile, roles } = useAuth();
  const isAdminUser = roles.includes("admin");
  const effectiveRole = isAdminUser && role === "professor" ? "admin" : role;
  const displayName = userName || profile?.full_name || "Utilizador";
  const initials = displayName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
  const roleLabel = effectiveRole === "admin" ? "Administrador" : effectiveRole === "professor" ? "Professor" : "Estudante";

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full">
        <AppSidebar role={effectiveRole} />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-16 flex items-center justify-between border-b bg-card px-4 gap-4">
            <div className="flex items-center gap-3">
              <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
              <GlobalSearch role={effectiveRole} />
            </div>
            <div className="flex items-center gap-3">
              <ThemeSwitcher variant="header" />
              <NotificationBell />
              <div className="flex items-center gap-3">
                <div className="hidden sm:block text-right">
                  <p className="text-sm font-medium leading-none">{displayName}</p>
                  <Badge variant="secondary" className="mt-1 text-[10px] font-normal px-1.5 py-0">{roleLabel}</Badge>
                </div>
                <Avatar className="h-9 w-9 border-2 border-secondary">
                  <AvatarFallback className="bg-primary text-primary-foreground text-xs font-semibold">{initials}</AvatarFallback>
                </Avatar>
              </div>
            </div>
          </header>
          <main className="flex-1 p-4 md:p-6 overflow-auto">
            {children}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
