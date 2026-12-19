import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import {
  Users, BookOpen, GraduationCap, ClipboardList,
  TrendingUp, AlertTriangle, Activity, FolderOpen,
  Shield, BarChart3, Calendar, ArrowUpRight,
  Clock, Zap, Eye, ChevronRight, ShieldCheck
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { formatDistanceToNow, format } from "date-fns";
import { pt } from "date-fns/locale";
import { useNavigate } from "react-router-dom";
import {
  PieChart, Pie, Cell, AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer
} from "recharts";
import { useTheme } from "@/contexts/ThemeContext";

const CHART_COLORS = {
  primary: "hsl(var(--primary))",
  secondary: "hsl(var(--secondary))",
  accent: "hsl(var(--accent))",
  info: "hsl(var(--info))",
  success: "hsl(var(--success))",
  danger: "hsl(var(--destructive))",
};

function getInitials(name?: string | null) {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  return parts.slice(0, 2).map((n) => n[0]?.toUpperCase() || "").join("");
}

const AVATAR_COLORS = [
  "bg-violet-500", "bg-blue-500", "bg-emerald-500", "bg-amber-500",
  "bg-rose-500", "bg-cyan-500", "bg-fuchsia-500", "bg-orange-500",
];

function avatarColor(name?: string | null) {
  const safeName = name || "Utilizador";
  let hash = 0;
  for (let i = 0; i < safeName.length; i++) hash = safeName.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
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

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] },
});

export default function AdminDashboard() {
  const { profile } = useAuth();
  const { chartPalette } = useTheme();
  const navigate = useNavigate();
  const firstName = profile?.full_name?.split(" ")[0] ?? "Administrador";

  // ── Queries ──
  const { data: studentCount = 0 } = useQuery({
    queryKey: ["admin-student-count"],
    queryFn: async () => {
      const { count, error } = await supabase.from("user_roles").select("*", { count: "exact", head: true }).eq("role", "student");
      if (error) console.error("Erro studentCount:", error);
      return count ?? 0;
    },
  });

  const { data: professorCount = 0 } = useQuery({
    queryKey: ["admin-professor-count"],
    queryFn: async () => {
      const { count, error } = await supabase.from("user_roles").select("*", { count: "exact", head: true }).eq("role", "professor");
      if (error) console.error("Erro professorCount:", error);
      return count ?? 0;
    },
  });

  const { data: courseCount = 0 } = useQuery({
    queryKey: ["admin-course-count"],
    queryFn: async () => {
      const { count, error } = await supabase.from("courses").select("*", { count: "exact", head: true });
      if (error) console.error("Erro courseCount:", error);
      return count ?? 0;
    },
  });

  const { data: subjectCount = 0 } = useQuery({
    queryKey: ["admin-subject-count"],
    queryFn: async () => {
      const { count, error } = await supabase.from("subjects").select("*", { count: "exact", head: true });
      if (error) console.error("Erro subjectCount:", error);
      return count ?? 0;
    },
  });

  const { data: activeExams = 0 } = useQuery({
    queryKey: ["admin-active-exams"],
    queryFn: async () => {
      const { count, error } = await supabase.from("exam_results").select("*", { count: "exact", head: true }).eq("status", "in_progress");
      if (error) console.error("Erro activeExams:", error);
      return count ?? 0;
    },
  });

  const { data: realAlerts = { total: 0, pendingIdentityAlerts: 0, examPhotoAlerts: 0, activeExamAlerts: 0 } } = useQuery({
    queryKey: ["admin-real-alerts"],
    queryFn: async () => {
      const [identityRes, photoRes, examRes] = await Promise.all([
        (supabase as any)
          .from("verificacoes_identidade")
          .select("id", { count: "exact", head: true })
          .eq("estado_revisao", "pendente")
          .or("suspeita.eq.true,resultado.eq.nao_correspondencia"),
        supabase
          .from("exam_photos")
          .select("id", { count: "exact", head: true })
          .in("match_status", ["mismatch", "warning"]),
        supabase
          .from("exam_results")
          .select("id", { count: "exact", head: true })
          .in("status", ["in_progress", "requires_info", "terminated"])
          .or("tab_switches.gt.2,status.eq.requires_info,status.eq.terminated"),
      ]);

      const pendingIdentityAlerts = identityRes.count ?? 0;
      const examPhotoAlerts = photoRes.count ?? 0;
      const activeExamAlerts = examRes.count ?? 0;

      return {
        total: pendingIdentityAlerts + examPhotoAlerts + activeExamAlerts,
        pendingIdentityAlerts,
        examPhotoAlerts,
        activeExamAlerts,
      };
    },
    refetchInterval: 30000,
  });

  const alertCount = realAlerts.total;

  const { data: weeklyLogs = [] } = useQuery({
    queryKey: ["admin-weekly-logs"],
    queryFn: async () => {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const { data } = await supabase
        .from("activity_logs")
        .select("action, created_at")
        .gte("created_at", sevenDaysAgo)
        .order("created_at", { ascending: false })
        .limit(500);
      return data ?? [];
    },
  });

  const { data: logs = [] } = useQuery({
    queryKey: ["admin-recent-logs-enriched"],
    queryFn: async () => {
      const { data: rawLogs, error: logsError } = await supabase
        .from("activity_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(8);
      if (logsError || !rawLogs?.length) return [];
      const { data: profiles } = await supabase.from("profiles").select("id, full_name, email");
      const profileMap: Record<string, { full_name: string; email: string }> = {};
      for (const p of profiles ?? []) profileMap[p.id] = { full_name: p.full_name, email: p.email };
      return rawLogs.map((l) => ({ ...l, profile: l.user_id ? profileMap[l.user_id] ?? null : null }));
    },
  });

  const { data: examResults = [] } = useQuery({
    queryKey: ["admin-exam-results-chart"],
    queryFn: async () => {
      const { data, error } = await supabase.from("exam_results").select("score, max_score, status, completed_at");
      if (error) console.error("Erro examResults:", error);
      return data ?? [];
    },
  });

  // ── Computed data ──
  const completed = examResults.filter((r) => r.status === "completed");
  const passCount = completed.filter(
    (r) => r.score !== null && r.score !== undefined && r.max_score !== null && r.max_score !== undefined && r.max_score > 0 && r.score >= r.max_score * 0.5
  ).length;
  const failCount = Math.max(0, completed.length - passCount);
  const passRate = completed.length > 0 ? Math.round((passCount / completed.length) * 100) : 0;

  const pieData = [
    { name: "Aprovados", value: passCount },
    { name: "Reprovados", value: failCount },
  ];

  // Weekly activity from logs (last 7 days)
  const weekDays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const activityByDay = weekDays.map(() => ({ logins: 0, alerts: 0, actions: 0 }));
  for (const log of weeklyLogs) {
    if (!log.created_at) continue;
    const d = new Date(log.created_at).getDay();
    if (isNaN(d)) continue;
    const a = (log.action || "").toLowerCase();
    if (a.includes("login") || a.includes("registo") || a.includes("entrou")) activityByDay[d].logins++;
    else if (a.includes("alert") || a.includes("fraude") || a.includes("switch") || a.includes("proctoring_")) activityByDay[d].alerts++;
    else activityByDay[d].actions++;
  }
  const areaData = weekDays.map((name, i) => ({
    name,
    Logins: activityByDay[i].logins,
    Alertas: activityByDay[i].alerts,
    Ações: activityByDay[i].actions,
  }));

  const getLogType = (action?: string | null) => {
    const a = (action || "").toLowerCase();
    if (a.includes("login") || a.includes("registo") || a.includes("entrou")) return "login";
    if (a.includes("logout") || a.includes("saiu")) return "logout";
    if (a.includes("alert") || a.includes("fraude") || a.includes("switch") || a.includes("proctoring_")) return "alert";
    return "action";
  };

  const logBadges: Record<string, { label: string; classes: string }> = {
    login: { label: "Login", classes: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" },
    logout: { label: "Logout", classes: "bg-slate-500/10 text-slate-500 border-slate-500/20" },
    alert: { label: "Alerta", classes: "bg-red-500/10 text-red-600 border-red-500/20" },
    action: { label: "Ação", classes: "bg-blue-500/10 text-blue-600 border-blue-500/20" },
  };

  const statsCards = [
    {
      title: "Estudantes",
      value: studentCount,
      icon: GraduationCap,
      gradient: "from-blue-600 to-blue-800",
      iconBg: "bg-blue-500/20",
      subtitle: "matriculados",
      path: "/admin/students",
    },
    {
      title: "Professores",
      value: professorCount,
      icon: Users,
      gradient: "from-emerald-600 to-teal-700",
      iconBg: "bg-emerald-500/20",
      subtitle: "ativos",
      path: "/admin/professors",
    },
    {
      title: "Cursos",
      value: courseCount,
      icon: BookOpen,
      gradient: "from-violet-600 to-purple-800",
      iconBg: "bg-violet-500/20",
      subtitle: "disponíveis",
      path: "/admin/courses",
    },
    {
      title: "Disciplinas",
      value: subjectCount,
      icon: FolderOpen,
      gradient: "from-amber-500 to-orange-600",
      iconBg: "bg-amber-500/20",
      subtitle: "cadastradas",
      path: "/admin/subjects",
    },
  ];

  const quickActions = [
    { label: "Gerir Estudantes", icon: GraduationCap, path: "/admin/students", color: "text-blue-500" },
    { label: "Gerir Professores", icon: Users, path: "/admin/professors", color: "text-emerald-500" },
    { label: "Gerir Cursos", icon: BookOpen, path: "/admin/courses", color: "text-violet-500" },
    { label: "Gerir Disciplinas", icon: FolderOpen, path: "/admin/subjects", color: "text-amber-500" },
    { label: "Ver Estatísticas", icon: BarChart3, path: "/admin/stats", color: "text-cyan-500" },
    { label: "Verificação Facial", icon: ShieldCheck, path: "/admin/verificacoes-identidade", color: "text-emerald-500" },
    { label: "Ver Logs", icon: Eye, path: "/admin/logs", color: "text-rose-500" },
  ];

  return (
    <DashboardLayout role="admin">
      {/* ── Hero greeting ── */}
      <motion.div {...fadeUp(0)} className="mb-8">
        <div className="relative overflow-hidden rounded-2xl gradient-hero p-6 md:p-8 text-white">
          <div className="absolute inset-0 opacity-10">
            <div className="absolute -right-8 -top-8 h-40 w-40 rounded-full bg-white/20 blur-2xl" />
            <div className="absolute -left-4 -bottom-4 h-32 w-32 rounded-full bg-white/10 blur-xl" />
          </div>
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Calendar className="h-4 w-4 opacity-70" />
                <span className="text-sm opacity-70">
                  {format(new Date(), "EEEE, d 'de' MMMM 'de' yyyy", { locale: pt })}
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl font-heading font-bold">
                {getGreeting()}, {firstName}
              </h1>
              <p className="text-sm opacity-80 mt-1">
                Aqui está o resumo da sua plataforma UniOnline
              </p>
            </div>
            <div className="flex items-center gap-3">
              {activeExams > 0 && (
                <div className="flex items-center gap-2 bg-white/10 backdrop-blur-sm rounded-full px-4 py-2">
                  <div className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-400" />
                  </div>
                  <span className="text-sm font-medium">{activeExams} exame{activeExams !== 1 ? "s" : ""} em curso</span>
                </div>
              )}
              {alertCount > 0 && (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="flex items-center gap-2 bg-red-500/20 hover:bg-red-500/30 backdrop-blur-sm rounded-full px-4 py-2 transition-colors cursor-pointer"
                    >
                      <AlertTriangle className="h-4 w-4 text-red-300" />
                      <span className="text-sm font-medium">{alertCount} alerta{alertCount !== 1 ? "s" : ""}</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-80 p-3 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Alertas Reais Pendentes
                    </p>
                    {realAlerts.pendingIdentityAlerts > 0 && (
                      <button
                        type="button"
                        onClick={() => navigate("/admin/verificacoes-identidade")}
                        className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted text-left text-xs transition-colors"
                      >
                        <span>Verificações faciais suspeitas pendentes</span>
                        <Badge variant="destructive" className="text-[10px]">
                          {realAlerts.pendingIdentityAlerts}
                        </Badge>
                      </button>
                    )}
                    {realAlerts.examPhotoAlerts > 0 && (
                      <button
                        type="button"
                        onClick={() => navigate("/admin/exam-photos")}
                        className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted text-left text-xs transition-colors"
                      >
                        <span>Fotos de exame com divergência</span>
                        <Badge variant="destructive" className="text-[10px]">
                          {realAlerts.examPhotoAlerts}
                        </Badge>
                      </button>
                    )}
                    {realAlerts.activeExamAlerts > 0 && (
                      <button
                        type="button"
                        onClick={() => navigate("/admin/exams")}
                        className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted text-left text-xs transition-colors"
                      >
                        <span>Exames ativos/pendentes com infrações</span>
                        <Badge variant="destructive" className="text-[10px]">
                          {realAlerts.activeExamAlerts}
                        </Badge>
                      </button>
                    )}
                  </PopoverContent>
                </Popover>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {/* ── Stats cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {statsCards.map((card, i) => {
          const Icon = card.icon;
          return (
            <motion.div key={card.title} {...fadeUp(0.05 + i * 0.05)}>
              <Card
                role="button"
                tabIndex={0}
                onClick={() => navigate(card.path)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    navigate(card.path);
                  }
                }}
                className="relative overflow-hidden border-0 shadow-elevated hover:shadow-glow hover:-translate-y-0.5 transition-all duration-300 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className={`absolute inset-0 bg-gradient-to-br ${card.gradient} opacity-[0.03] group-hover:opacity-[0.08] transition-opacity pointer-events-none`} />
                <CardContent className="p-5">
                  <div className="flex items-start justify-between">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                        {card.title}
                        <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </p>
                      <p className="text-3xl font-heading font-bold tracking-tight">
                        {card.value.toLocaleString()}
                      </p>
                      <p className="text-xs text-muted-foreground">{card.subtitle}</p>
                    </div>
                    <div className={`h-12 w-12 rounded-xl ${card.iconBg} flex items-center justify-center group-hover:scale-105 transition-transform`}>
                      <Icon className={`h-6 w-6 ${card.gradient.includes("blue") ? "text-blue-600" : card.gradient.includes("emerald") ? "text-emerald-600" : card.gradient.includes("violet") ? "text-violet-600" : "text-amber-600"}`} />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {/* ── Charts row ── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mb-8">
        {/* Activity area chart - 3 cols */}
        <motion.div {...fadeUp(0.25)} className="lg:col-span-3">
          <Card className="h-full">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base font-heading">
                  <Activity className="h-5 w-5 text-secondary" />
                  Atividade Semanal
                </CardTitle>
                <Badge variant="outline" className="text-[10px] gap-1">
                  <Clock className="h-3 w-3" />
                  Últimos 7 dias
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={areaData} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="loginGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={chartPalette[0]} stopOpacity={0.32} />
                      <stop offset="100%" stopColor={chartPalette[0]} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="alertGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={CHART_COLORS.danger} stopOpacity={0.3} />
                      <stop offset="100%" stopColor={CHART_COLORS.danger} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="actionGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={chartPalette[1]} stopOpacity={0.3} />
                      <stop offset="100%" stopColor={chartPalette[1]} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border) / 0.6)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                  <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--popover))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                      color: "hsl(var(--popover-foreground))",
                      fontSize: "12px",
                    }}
                  />
                  <Area type="monotone" dataKey="Logins" stroke={chartPalette[0]} fill="url(#loginGrad)" strokeWidth={2} />
                  <Area type="monotone" dataKey="Alertas" stroke={CHART_COLORS.danger} fill="url(#alertGrad)" strokeWidth={2} />
                  <Area type="monotone" dataKey="Ações" stroke={chartPalette[1]} fill="url(#actionGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </motion.div>

        {/* Approval rate - 2 cols */}
        <motion.div {...fadeUp(0.3)} className="lg:col-span-2">
          <Card className="h-full">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base font-heading">
                <TrendingUp className="h-5 w-5 text-secondary" />
                Taxa de Aprovação
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center justify-center">
              {completed.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
                  <BarChart3 className="h-10 w-10 opacity-30" />
                  <p className="text-sm">Sem dados de exames.</p>
                </div>
              ) : (
                <>
                  <div className="relative w-full h-[190px] flex items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={55}
                          outerRadius={78}
                          dataKey="value"
                          paddingAngle={3}
                          strokeWidth={0}
                        >
                          <Cell fill={CHART_COLORS.success} />
                          <Cell fill={CHART_COLORS.danger} />
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "hsl(var(--popover))",
                            border: "1px solid hsl(var(--border))",
                            borderRadius: "8px",
                            color: "hsl(var(--popover-foreground))",
                            fontSize: "12px",
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <p className="text-3xl font-heading font-bold">{passRate}%</p>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider">aprovação</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-6 mt-2">
                    <div className="flex items-center gap-2">
                      <div className="h-3 w-3 rounded-full" style={{ backgroundColor: CHART_COLORS.success }} />
                      <span className="text-xs text-muted-foreground">Aprovados ({passCount})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-3 w-3 rounded-full" style={{ backgroundColor: CHART_COLORS.danger }} />
                      <span className="text-xs text-muted-foreground">Reprovados ({failCount})</span>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* ── Bottom row: Activity feed + Quick actions ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Activity feed - 2 cols */}
        <motion.div {...fadeUp(0.35)} className="lg:col-span-2">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base font-heading">
                  <Shield className="h-5 w-5 text-secondary" />
                  Atividade Recente
                </CardTitle>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-muted-foreground hover:text-foreground gap-1"
                  onClick={() => navigate("/admin/logs")}
                >
                  Ver tudo <ChevronRight className="h-3 w-3" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {logs.length === 0 && (
                  <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
                    <Activity className="h-10 w-10 opacity-30" />
                    <p className="text-sm">Sem atividade registada.</p>
                  </div>
                )}
                {logs.map((log: any, i: number) => {
                  const type = getLogType(log.action);
                  const badge = logBadges[type];
                  const name = log.profile?.full_name ?? "Desconhecido";
                  const color = avatarColor(name);
                  return (
                    <motion.div
                      key={log.id || i}
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.4 + i * 0.04, duration: 0.3 }}
                      className="flex items-center gap-3 p-3 rounded-xl bg-muted/30 hover:bg-muted/60 transition-all duration-200 group"
                    >
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-[10px] font-semibold shrink-0 ${color}`}>
                        {getInitials(name)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium truncate">{name}</p>
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${badge.classes}`}>
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{log.action || "Ação do sistema"}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[10px] text-muted-foreground whitespace-nowrap">
                          {formatTimeAgo(log.created_at)}
                        </p>
                        {log.ip_address && (
                          <code className="text-[9px] text-muted-foreground/60">{log.ip_address}</code>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Quick actions - 1 col */}
        <motion.div {...fadeUp(0.4)}>
          <Card className="h-full">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base font-heading">
                <Zap className="h-5 w-5 text-accent" />
                Ações Rápidas
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-2">
                {quickActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.path}
                      onClick={() => navigate(action.path)}
                      className="flex items-center gap-3 p-3 rounded-xl text-left bg-muted/30 hover:bg-muted/60 hover:shadow-card transition-all duration-200 group"
                    >
                      <div className="h-9 w-9 rounded-lg bg-background flex items-center justify-center shrink-0 shadow-sm group-hover:shadow-md transition-shadow">
                        <Icon className={`h-4 w-4 ${action.color}`} />
                      </div>
                      <span className="text-sm font-medium flex-1">{action.label}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                    </button>
                  );
                })}
              </div>

              {/* Summary mini-stats */}
              <div className="mt-5 pt-4 border-t space-y-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Resumo</p>
                {[
                  { label: "Exames em andamento", value: activeExams, dot: "bg-blue-500", path: "/admin/exams" },
                  {
                    label: "Alertas ativos",
                    value: alertCount,
                    dot: "bg-red-500",
                    path:
                      realAlerts.pendingIdentityAlerts > 0
                        ? "/admin/verificacoes-identidade"
                        : realAlerts.examPhotoAlerts > 0
                        ? "/admin/exam-photos"
                        : "/admin/logs",
                  },
                  { label: "Total utilizadores", value: (studentCount as number) + (professorCount as number), dot: "bg-emerald-500", path: "/admin/students" },
                  { label: "Exames concluídos", value: completed.length, dot: "bg-violet-500", path: "/admin/exams" },
                ].map((item, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => navigate(item.path)}
                    className="w-full flex items-center justify-between rounded-md px-1 py-0.5 hover:bg-muted/60 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2">
                      <div className={`h-2 w-2 rounded-full ${item.dot}`} />
                      <span className="text-xs text-muted-foreground">{item.label}</span>
                    </div>
                    <span className="text-sm font-semibold tabular-nums">{item.value}</span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </DashboardLayout>
  );
}

