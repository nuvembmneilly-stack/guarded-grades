import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useState } from "react";
import { LogIn, LogOut, AlertTriangle, Eye, Users, TrendingUp, ShieldCheck } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatDistanceToNow } from "date-fns";
import { pt } from "date-fns/locale";

const icons: Record<string, any> = {
  login: LogIn,
  logout: LogOut,
  alert: AlertTriangle,
  action: Eye,
};
const badgeVariants: Record<string, string> = {
  login: "bg-green-500/10 text-green-600 border-green-500/20",
  logout: "bg-slate-500/10 text-slate-500 border-slate-500/20",
  alert: "bg-red-500/10 text-red-600 border-red-500/20",
  action: "bg-blue-500/10 text-blue-600 border-blue-500/20",
};
const badgeLabels: Record<string, string> = {
  login: "Login",
  logout: "Logout",
  alert: "Alerta",
  action: "Ação",
};

function getLogType(action?: string | null) {
  const a = (action || "").toLowerCase();
  if (a.includes("login") || a.includes("entrou") || a.includes("registo")) return "login";
  if (a.includes("logout") || a.includes("saiu")) return "logout";
  if (a.includes("alert") || a.includes("fraude") || a.includes("switch") || a.includes("proctoring_")) return "alert";
  return "action";
}

function getInitials(name?: string | null) {
  if (!name) return "U";
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || "")
    .join("");
}

const AVATAR_COLORS = [
  "bg-violet-500",
  "bg-blue-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-cyan-500",
  "bg-fuchsia-500",
  "bg-orange-500",
];

function avatarColor(name?: string | null) {
  const safeName = name || "Utilizador";
  let hash = 0;
  for (let i = 0; i < safeName.length; i++) hash = safeName.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function formatTimeAgo(dateStr?: string | null) {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "—";
    return formatDistanceToNow(d, { addSuffix: true, locale: pt });
  } catch {
    return "—";
  }
}

export default function AdminLogs() {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["admin-logs"],
    queryFn: async () => {
      // Fetch logs
      const { data: rawLogs, error: logsErr } = await supabase
        .from("activity_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

      if (logsErr) {
        console.error("Erro ao buscar logs:", logsErr.message);
        return [];
      }
      if (!rawLogs || rawLogs.length === 0) return [];

      // Fetch all profiles so we can enrich the logs client-side
      // (avoids RLS cross-user join issues)
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email");

      const profileMap: Record<string, { full_name: string; email: string }> = {};
      for (const p of profiles ?? []) {
        profileMap[p.id] = { full_name: p.full_name, email: p.email };
      }

      return rawLogs.map((log) => ({
        ...log,
        profiles: log.user_id ? (profileMap[log.user_id] ?? null) : null,
      }));
    },
  });

  const { data: attendanceAuditLogs = [] } = useQuery({
    queryKey: ["admin-attendance-audit-logs"],
    queryFn: async () => {
      const { data: rows } = await (supabase as any)
        .from("attendance_audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (!rows?.length) return [];

      const userIds = Array.from(
        new Set(rows.flatMap((r: any) => [r.student_id, r.actor_id]).filter(Boolean))
      ) as string[];
      const subjectIds = Array.from(new Set(rows.map((r: any) => r.subject_id).filter(Boolean))) as string[];

      const [{ data: profs }, { data: subs }] = await Promise.all([
        userIds.length ? supabase.from("profiles").select("id, full_name").in("id", userIds) : Promise.resolve({ data: [] }),
        subjectIds.length ? supabase.from("subjects").select("id, name").in("id", subjectIds) : Promise.resolve({ data: [] }),
      ]);

      const profMap = Object.fromEntries((profs || []).map((p: any) => [p.id, p.full_name]));
      const subMap = Object.fromEntries((subs || []).map((s: any) => [s.id, s.name]));

      return rows.map((r: any) => ({
        ...r,
        studentName: r.student_id ? profMap[r.student_id] || r.student_id : "—",
        actorName: r.actor_id ? profMap[r.actor_id] || "Sistema" : "Sistema",
        subjectName: r.subject_id ? subMap[r.subject_id] || "Geral" : "Geral",
      }));
    },
  });

  // Compute per-user login count
  const userAccessMap: Record<string, { uid: string; name: string; email: string; count: number }> = {};
  for (const log of logs) {
    const type = getLogType(log.action);
    if (type !== "login") continue;
    const uid = log.user_id ?? "unknown";
    const name = log.profiles?.full_name ?? "Desconhecido";
    const email = log.profiles?.email ?? "—";
    if (!userAccessMap[uid]) {
      userAccessMap[uid] = { uid, name, email, count: 0 };
    }
    userAccessMap[uid].count += 1;
  }
  const topUsers = Object.values(userAccessMap).sort((a, b) => b.count - a.count).slice(0, 6);

  return (
    <DashboardLayout role="admin">
      <PageHeader title="Logs de Acesso" subtitle="Monitoramento de atividade da plataforma" />

      {/* Access summary cards */}
      {topUsers.length > 0 && (
        <Card className="mb-6">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-primary" />
              Acessos por Utilizador
              <span className="ml-auto inline-flex items-center gap-1 text-xs font-normal text-muted-foreground border rounded-full px-2 py-0.5">
                <Users className="h-3 w-3" />
                {topUsers.length} utilizadores
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {topUsers.map((u) => {
                const color = avatarColor(u.name);
                return (
                  <div
                    key={u.uid}
                    className="flex items-center gap-3 p-3 rounded-lg border bg-muted/30 hover:bg-muted/50 transition-colors"
                  >
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-semibold shrink-0 ${color}`}
                    >
                      {getInitials(u.name)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{u.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end">
                      <span className="text-lg font-bold text-primary leading-none">{u.count}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {u.count === 1 ? "acesso" : "acessos"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="access" className="space-y-4">
        <TabsList>
          <TabsTrigger value="access">Logs de Acesso ({logs.length})</TabsTrigger>
          <TabsTrigger value="attendance_audit" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> Auditoria de Assiduidade & Notas ({attendanceAuditLogs.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="access">
      {/* Detailed log table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Registo Detalhado de Atividade</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Tipo</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Utilizador</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Ação</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">IP</th>
                  <th className="text-left p-4 text-xs font-medium text-muted-foreground">Hora</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-muted-foreground">
                      A carregar...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-muted-foreground">
                      Sem logs registados.
                    </td>
                  </tr>
                ) : (
                  logs.map((l: any, i: number) => {
                    const type = getLogType(l.action);
                    const Icon = icons[type];
                    const name = l.profiles?.full_name ?? "Desconhecido";
                    const email = l.profiles?.email ?? "—";
                    const color = avatarColor(name);
                    return (
                      <tr
                        key={l.id || i}
                        className="border-b last:border-0 hover:bg-muted/30 transition-colors"
                      >
                        {/* Type badge */}
                        <td className="p-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${badgeVariants[type]}`}
                          >
                            <Icon className="h-3 w-3" />
                            {badgeLabels[type]}
                          </span>
                        </td>

                        {/* User */}
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[10px] font-semibold shrink-0 ${color}`}
                            >
                              {getInitials(name)}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium leading-tight truncate max-w-[160px]">
                                {name}
                              </p>
                              <p className="text-[11px] text-muted-foreground truncate max-w-[160px]">
                                {email}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Action */}
                        <td className="p-4 text-sm max-w-[220px]">
                          <span className="truncate block">{l.action || "Ação do sistema"}</span>
                        </td>

                        {/* IP */}
                        <td className="p-4">
                          <code className="text-xs bg-muted px-1.5 py-0.5 rounded">
                            {l.ip_address || "—"}
                          </code>
                        </td>

                        {/* Time */}
                        <td className="p-4 text-xs text-muted-foreground whitespace-nowrap">
                          {formatTimeAgo(l.created_at)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
        </TabsContent>

        <TabsContent value="attendance_audit">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Histórico de Auditoria — Presenças, Justificações, Políticas & Notas</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground">Entidade</th>
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground">Ação</th>
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground">Disciplina</th>
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground">Estudante</th>
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground">Responsável</th>
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground">Data/Hora</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendanceAuditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-sm text-muted-foreground">
                          Sem registos de auditoria ainda.
                        </td>
                      </tr>
                    ) : (
                      attendanceAuditLogs.map((au: any) => (
                        <tr key={au.id} className="border-b last:border-0 text-xs">
                          <td className="p-3 font-medium">{au.entity_type}</td>
                          <td className="p-3">{au.action}</td>
                          <td className="p-3">{au.subjectName}</td>
                          <td className="p-3">{au.studentName}</td>
                          <td className="p-3">{au.actorName}</td>
                          <td className="p-3 text-muted-foreground">{formatTimeAgo(au.created_at)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </DashboardLayout>
  );
}

