import { useState, useMemo } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Bell, Check, CheckCheck, ExternalLink, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { formatMaputoDateTime } from "@/lib/dateTimeMaputo";
import { NOTIFICATION_TYPE_META } from "@/components/notifications/NotificationBell";
import { PushNotificationToggle } from "@/components/notifications/PushNotificationToggle";
import { toast } from "sonner";

export default function NotificationsHistoryPage() {
  const { user, roles } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filterTab, setFilterTab] = useState<"all" | "unread" | "read" | "classes">("all");

  const dashboardRole: "admin" | "professor" | "student" = roles.includes("admin")
    ? "admin"
    : roles.includes("professor")
    ? "professor"
    : "student";

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ["notifications-history", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(150);
      if (error) throw error;
      return data || [];
    },
    enabled: !!user,
    refetchInterval: 30000,
  });

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("notifications")
        .update({ read: true, read_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications-history"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("notifications")
        .update({ read: true, read_at: new Date().toISOString() })
        .eq("user_id", user!.id)
        .eq("read", false);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications-history"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.success("Todas as notificações foram marcadas como lidas.");
    },
  });

  const deleteNotification = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("notifications")
        .delete()
        .eq("id", id)
        .eq("user_id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications-history"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const filtered = useMemo(() => {
    return notifications.filter((n: any) => {
      if (filterTab === "unread") return !n.read;
      if (filterTab === "read") return n.read;
      if (filterTab === "classes") return String(n.type || "").startsWith("class_");
      return true;
    });
  }, [notifications, filterTab]);

  const unreadCount = notifications.filter((n: any) => !n.read).length;

  return (
    <DashboardLayout role={dashboardRole}>
      <PageHeader
        title="Centro e Histórico de Notificações"
        subtitle="Acompanha lembretes de aulas, reagendamentos e preferências de alertas"
        actions={
          unreadCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
              className="gap-1.5"
            >
              <CheckCheck className="h-4 w-4" />
              Marcar todas como lidas ({unreadCount})
            </Button>
          )
        }
      />

      <div className="space-y-6 max-w-4xl">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-heading">Preferências de Notificações Push</CardTitle>
          </CardHeader>
          <CardContent>
            <PushNotificationToggle />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle className="text-base font-heading flex items-center gap-2">
              <Bell className="h-4 w-4 text-primary" />
              Histórico ({filtered.length})
            </CardTitle>
            <Tabs value={filterTab} onValueChange={(v: any) => setFilterTab(v)}>
              <TabsList className="h-8">
                <TabsTrigger value="all" className="text-xs px-3">Todas</TabsTrigger>
                <TabsTrigger value="unread" className="text-xs px-3">Não lidas ({unreadCount})</TabsTrigger>
                <TabsTrigger value="classes" className="text-xs px-3">Aulas</TabsTrigger>
                <TabsTrigger value="read" className="text-xs px-3">Lidas</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>

          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">A carregar notificações...</div>
            ) : filtered.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                Nenhuma notificação encontrada para este filtro.
              </div>
            ) : (
              <div className="divide-y">
                {filtered.map((n: any) => {
                  const meta = NOTIFICATION_TYPE_META[n.type || "general"] || NOTIFICATION_TYPE_META.general;
                  return (
                    <div
                      key={n.id}
                      className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        !n.read ? "bg-primary/5" : "hover:bg-muted/30"
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold">{n.title}</span>
                          <Badge variant="outline" className={`text-[10px] ${meta.badgeClass}`}>
                            {meta.label}
                          </Badge>
                          {!n.read && (
                            <Badge className="bg-primary text-primary-foreground text-[10px]">Nova</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">{n.message}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatMaputoDateTime(n.created_at)} (Africa/Maputo)
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {n.link && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs gap-1"
                            onClick={() => {
                              if (!n.read) markRead.mutate(n.id);
                              navigate(n.link);
                            }}
                          >
                            Ver aula <ExternalLink className="h-3 w-3" />
                          </Button>
                        )}
                        {!n.read && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs gap-1"
                            onClick={() => markRead.mutate(n.id)}
                          >
                            <Check className="h-3.5 w-3.5" /> Lida
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => deleteNotification.mutate(n.id)}
                          title="Eliminar notificação"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
