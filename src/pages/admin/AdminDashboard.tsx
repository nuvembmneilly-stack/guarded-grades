import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { StatsCard, PageHeader } from "@/components/dashboard/StatsCard";
import { Users, BookOpen, GraduationCap, ClipboardList, TrendingUp, AlertTriangle, Activity, FolderOpen } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatDistanceToNow } from "date-fns";
import { pt } from "date-fns/locale";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";

const CHART_COLORS = ["hsl(175, 60%, 40%)", "hsl(217, 71%, 25%)", "hsl(37, 95%, 55%)", "hsl(205, 80%, 50%)", "hsl(152, 60%, 42%)"];

export default function AdminDashboard() {
  const { data: studentCount = 0 } = useQuery({
    queryKey: ["admin-student-count"],
    queryFn: async () => {
      const { count } = await supabase.from("user_roles").select("*", { count: "exact", head: true }).eq("role", "student");
      return count ?? 0;
    },
  });

  const { data: professorCount = 0 } = useQuery({
    queryKey: ["admin-professor-count"],
    queryFn: async () => {
      const { count } = await supabase.from("user_roles").select("*", { count: "exact", head: true }).eq("role", "professor");
      return count ?? 0;
    },
  });

  const { data: courseCount = 0 } = useQuery({
    queryKey: ["admin-course-count"],
    queryFn: async () => {
      const { count } = await supabase.from("courses").select("*", { count: "exact", head: true });
      return count ?? 0;
    },
  });

  const { data: subjectCount = 0 } = useQuery({
    queryKey: ["admin-subject-count"],
    queryFn: async () => {
      const { count } = await supabase.from("subjects").select("*", { count: "exact", head: true });
      return count ?? 0;
    },
  });

  const { data: activeExams = 0 } = useQuery({
    queryKey: ["admin-active-exams"],
    queryFn: async () => {
      const { count } = await supabase.from("exam_results").select("*", { count: "exact", head: true }).eq("status", "in_progress");
      return count ?? 0;
    },
  });

  const { data: logs = [] } = useQuery({
    queryKey: ["admin-recent-logs"],
    queryFn: async () => {
      const { data } = await supabase.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(5);
      return data ?? [];
    },
  });

  const { data: alertCount = 0 } = useQuery({
    queryKey: ["admin-alert-count"],
    queryFn: async () => {
      const { count } = await supabase.from("exam_results").select("*", { count: "exact", head: true }).gt("tab_switches", 2);
      return count ?? 0;
    },
  });

  const { data: examResults = [] } = useQuery({
    queryKey: ["admin-exam-results-chart"],
    queryFn: async () => {
      const { data } = await supabase.from("exam_results").select("score, max_score, status");
      return data ?? [];
    },
  });

  const completed = examResults.filter(r => r.status === "completed");
  const passCount = completed.filter(r => r.score && r.max_score && r.score >= r.max_score * 0.5).length;
  const failCount = completed.length - passCount;

  const pieData = [
    { name: "Aprovados", value: passCount },
    { name: "Reprovados", value: failCount },
  ];

  const barData = [
    { name: "Estudantes", value: studentCount },
    { name: "Professores", value: professorCount },
    { name: "Cursos", value: courseCount },
    { name: "Disciplinas", value: subjectCount },
  ];

  const typeColors: Record<string, string> = {
    login: "bg-success/10 text-success",
    exam: "bg-info/10 text-info",
    alert: "bg-destructive/10 text-destructive",
    default: "bg-secondary/10 text-secondary",
  };

  const getLogType = (action: string) => {
    if (action.toLowerCase().includes("login") || action.toLowerCase().includes("logout")) return "login";
    if (action.toLowerCase().includes("alert") || action.toLowerCase().includes("fraude")) return "alert";
    if (action.toLowerCase().includes("exam") || action.toLowerCase().includes("tab_switch")) return "exam";
    return "default";
  };

  return (
    <DashboardLayout role="admin">
      <PageHeader title="Dashboard do Administrador" subtitle="Visão geral da plataforma UniOnline" />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <StatsCard title="Estudantes" value={studentCount.toLocaleString()} icon={GraduationCap} variant="primary" />
        <StatsCard title="Professores" value={professorCount.toString()} icon={Users} />
        <StatsCard title="Cursos" value={courseCount.toString()} icon={BookOpen} variant="secondary" />
        <StatsCard title="Disciplinas" value={subjectCount.toString()} icon={FolderOpen} />
        <StatsCard title="Exames em Curso" value={activeExams.toString()} icon={ClipboardList} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
          <Card className="h-full">
            <CardHeader><CardTitle className="font-heading text-base">Visão Geral</CardTitle></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={barData}>
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                    {barData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
          <Card className="h-full">
            <CardHeader><CardTitle className="font-heading text-base">Taxa de Aprovação</CardTitle></CardHeader>
            <CardContent className="flex items-center justify-center">
              {completed.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sem dados de exames.</p>
              ) : (
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={pieData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                      <Cell fill="hsl(152, 60%, 42%)" />
                      <Cell fill="hsl(0, 72%, 51%)" />
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-heading text-base">
                <TrendingUp className="h-5 w-5 text-secondary" /> Resumo Rápido
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {[
                { label: "Exames em andamento", value: activeExams.toString(), color: "bg-info" },
                { label: "Alertas de fraude", value: alertCount.toString(), color: "bg-destructive" },
                { label: "Total cursos", value: courseCount.toString(), color: "bg-success" },
                { label: "Total disciplinas", value: subjectCount.toString(), color: "bg-secondary" },
              ].map((item, i) => (
                <div key={i} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`h-2 w-2 rounded-full ${item.color}`} />
                    <span className="text-sm text-muted-foreground">{item.label}</span>
                  </div>
                  <span className="text-sm font-semibold">{item.value}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-heading">
              <Activity className="h-5 w-5 text-secondary" /> Atividade Recente
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {logs.length === 0 && <p className="text-sm text-muted-foreground">Sem atividade registada.</p>}
              {logs.map((log) => {
                const logType = getLogType(log.action);
                return (
                  <div key={log.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                    <div className="flex items-center gap-3">
                      <Badge className={`${typeColors[logType]} border-0 text-[10px]`}>
                        {logType === "alert" ? <AlertTriangle className="h-3 w-3 mr-1" /> : null}
                        {logType}
                      </Badge>
                      <div>
                        <p className="text-sm font-medium">{log.action}</p>
                        <p className="text-xs text-muted-foreground">{log.ip_address || "N/A"}</p>
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatDistanceToNow(new Date(log.created_at), { addSuffix: true, locale: pt })}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </DashboardLayout>
  );
}
