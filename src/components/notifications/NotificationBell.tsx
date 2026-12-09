import { useState, useEffect } from "react";
import { Bell, CalendarClock, Check, CheckCheck, ExternalLink, Info, AlertTriangle, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { pt } from "date-fns/locale";
import { formatMaputoDateTime } from "@/lib/dateTimeMaputo";
import { toast } from "sonner";

export const NOTIFICATION_TYPE_META: Record<string, { label: string; badgeClass: string }> = {
  class_started: {
    label: "Em curso",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  class_reminder_15m: {
    label: "Em 15 min",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  },
  class_reminder_1h: {
    label: "Em 1 hora",
    badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
  },
  class_reminder_24h: {
    label: "Em 24 horas",
    badgeClass: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
  },
  class_rescheduled: {
    label: "Reagendada",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  },
  class_cancelled: {
    label: "Cancelada",
    badgeClass: "bg-destructive/15 text-destructive border-destructive/30",
  },
  class_scheduled: {
    label: "Nova aula",
    badgeClass: "bg-primary/15 text-primary border-primary/30",
  },
  general: {
    label: "Sistema",
    badgeClass: "bg-muted text-muted-foreground border-border",
  },
};

function getTypeIcon(type?: string) {
  if (type === "class_started") return <Video className="h-3.5 w-3.5 text-emerald-600 shrink-0" />;
  if (type === "class_cancelled") return <AlertTriangle className="h-3.5 w-3.5 text-destructive shrink-0" />;
  if (type?.startsWith("class_")) return <CalendarClock className="h-3.5 w-3.5 text-primary shrink-0" />;
  return <Info className="h-3.5 w-3.5 text-muted-foreground shrink-0" />;
}

export function NotificationBell() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) return [];
      return data || [];
    },
    enabled: !!user,
    refetchInterval: 30000,
  });

  // Atualização em tempo real sem recarregar a página
  useEffect(() => {
    if (!user?.id) return;

    const channel = supabase
      .channel(`user-notifications-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          queryClient.invalidateQueries({ queryKey: ["notifications", user.id] });
          if (payload.eventType === "INSERT" && payload.new) {
            const incoming = payload.new as any;
            toast.info(incoming.title || "Nova notificação", {
              description: incoming.message,
              action: incoming.link
                ? {
                    label: "Abrir",
                    onClick: () => navigate(incoming.link),
                  }
                : undefined,
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, queryClient, navigate]);

  const unreadCount = notifications.filter((n: any) => !n.read).length;

  const markOneRead = useMutation({
    mutationFn: async (notificationId: string) => {
      const { error } = await supabase
        .from("notifications")
        .update({ read: true, read_at: new Date().toISOString() })
        .eq("id", notificationId)
        .eq("user_id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", user?.id] }),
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", user?.id] }),
  });

  const handleOpenNotification = (n: any) => {
    if (!n.read) {
      markOneRead.mutate(n.id);
    }
    if (n.link) {
      setOpen(false);
      navigate(n.link);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Centro de Notificações"
          className="relative p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] flex items-center justify-center font-semibold">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[360px] sm:w-[400px] p-0" align="end">
        <div className="flex items-center justify-between p-3.5 border-b">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-heading font-semibold">Notificações</h4>
            {unreadCount > 0 && (
              <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                {unreadCount} não {unreadCount === 1 ? "lida" : "lidas"}
              </Badge>
            )}
          </div>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-7 gap-1 px-2"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Marcar todas
            </Button>
          )}
        </div>

        <ScrollArea className="max-h-[380px]">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground space-y-1">
              <Bell className="h-7 w-7 mx-auto opacity-30" />
              <p className="text-xs">Sem notificações registadas.</p>
            </div>
          ) : (
            notifications.map((n: any) => {
              const typeMeta = NOTIFICATION_TYPE_META[n.type || "general"] || NOTIFICATION_TYPE_META.general;
              return (
                <div
                  key={n.id}
                  onClick={() => handleOpenNotification(n)}
                  className={`p-3.5 border-b last:border-0 hover:bg-muted/50 transition-colors ${
                    n.link ? "cursor-pointer" : ""
                  } ${!n.read ? "bg-primary/5" : ""}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {getTypeIcon(n.type)}
                      <p className={`text-xs font-semibold truncate ${!n.read ? "text-foreground" : "text-muted-foreground"}`}>
                        {n.title}
                      </p>
                    </div>
                    <Badge variant="outline" className={`text-[9px] shrink-0 px-1.5 py-0 ${typeMeta.badgeClass}`}>
                      {typeMeta.label}
                    </Badge>
                  </div>

                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{n.message}</p>

                  <div className="flex items-center justify-between mt-2 gap-2">
                    <span
                      className="text-[10px] text-muted-foreground"
                      title={formatMaputoDateTime(n.created_at)}
                    >
                      {formatDistanceToNow(new Date(n.created_at), { addSuffix: true, locale: pt })}
                    </span>

                    <div className="flex items-center gap-2">
                      {n.link && (
                        <span className="text-[10px] text-primary font-medium inline-flex items-center gap-0.5">
                          Abrir <ExternalLink className="h-2.5 w-2.5" />
                        </span>
                      )}
                      {!n.read && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            markOneRead.mutate(n.id);
                          }}
                          className="text-[10px] text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-muted/60"
                          title="Marcar como lida"
                        >
                          <Check className="h-2.5 w-2.5" /> Lida
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </ScrollArea>

        <div className="p-2.5 border-t bg-muted/30 flex items-center justify-between">
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-xs h-7"
            onClick={() => {
              setOpen(false);
              navigate("/notifications");
            }}
          >
            Ver histórico completo e definições Push
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
