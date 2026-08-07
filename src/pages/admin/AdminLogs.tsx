import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { LogIn, LogOut, AlertTriangle, Eye } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatDistanceToNow } from "date-fns";
import { pt } from "date-fns/locale";

const icons: Record<string, any> = { login: LogIn, logout: LogOut, alert: AlertTriangle, action: Eye };
const colors: Record<string, string> = { login: "text-success", logout: "text-muted-foreground", alert: "text-destructive", action: "text-info" };

function getLogType(action: string) {
  const a = action.toLowerCase();
  if (a.includes("login")) return "login";
  if (a.includes("logout")) return "logout";
  if (a.includes("alert") || a.includes("fraude") || a.includes("switch")) return "alert";
  return "action";
}

export default function AdminLogs() {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["admin-logs"],
    queryFn: async () => {
      const { data } = await supabase.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(50);
      return data ?? [];
    },
  });

  return (
    <DashboardLayout role="admin">
      <PageHeader title="Logs de Acesso" subtitle="Monitoramento de atividade da plataforma" />
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Tipo</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Ação</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">IP</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Hora</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">A carregar...</td></tr>
                ) : logs.length === 0 ? (
                  <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">Sem logs registados.</td></tr>
                ) : logs.map((l) => {
                  const type = getLogType(l.action);
                  const Icon = icons[type];
                  return (
                    <tr key={l.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="p-4"><Icon className={`h-4 w-4 ${colors[type]}`} /></td>
                      <td className="p-4 text-sm">{l.action}</td>
                      <td className="p-4"><code className="text-xs bg-muted px-1.5 py-0.5 rounded">{l.ip_address || "—"}</code></td>
                      <td className="p-4 text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(l.created_at), { addSuffix: true, locale: pt })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </DashboardLayout>
  );
}
