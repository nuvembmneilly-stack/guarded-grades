import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useState } from "react";
import { Users, BookOpen, Award, TrendingUp, BarChart3, PieChart as PieIcon, UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ATTENDANCE_STATUS_META } from "@/lib/attendanceService";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { useTheme } from "@/contexts/ThemeContext";

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4, delay },
});

export default function AdminStats() {
  const { chartPalette } = useTheme();
  const { data: userCount = 0 } = useQuery({
    queryKey: ["stats-user-count"],
    queryFn: async () => {
      const { count } = await supabase.from("profiles").select("*", { count: "exact", head: true });
      return count ?? 0;
    },
  });

  const { data: courseCount = 0 } = useQuery({
    queryKey: ["stats-course-count"],
    queryFn: async () => {
      const { count } = await supabase.from("courses").select("*", { count: "exact", head: true });
      return count ?? 0;
    },
  });

  const { data: results = [] } = useQuery({
    queryKey: ["stats-results"],
    queryFn: async () => {
      const { data } = await supabase.from("exam_results").select("score, max_score, status, finished_at");
      return data ?? [];
    },
  });

  const { data: courseDistribution = [] } = useQuery({
    queryKey: ["stats-course-distribution"],
    queryFn: async () => {
      const { data: subjects } = await supabase.from("subjects").select("id, course_id, courses(name)");
      const { data: enrollments } = await supabase.from("enrollments").select("subject_id");
      const subjectCourseMap: Record<string, string> = {};
      subjects?.forEach((s) => {
        if (s.course_id) subjectCourseMap[s.id] = (s as any).courses?.name || "Outros";
      });
      const counts: Record<string, number> = {};
      enrollments?.forEach((e) => {
        const courseName = subjectCourseMap[e.subject_id] || "Outros";
        counts[courseName] = (counts[courseName] || 0) + 1;
      });
      const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
      return Object.entries(counts).map(([name, count]) => ({ name, value: count, pct: Math.round((count / total) * 100) })).sort((a, b) => b.pct - a.pct);
    },
  });

  const [subjectFilter, setSubjectFilter] = useState("all");
  const [studentFilter, setStudentFilter] = useState("all");

  const { data: attendanceOverview } = useQuery({
    queryKey: ["admin-stats-attendance"],
    queryFn: async () => {
      const [{ data: sessions }, { data: att }, { data: just }, { data: subs }, { data: profs }] =
        await Promise.all([
          (supabase as any).from("class_sessions").select("id, subject_id, title, status, starts_at"),
          (supabase as any).from("class_attendance").select("*").order("updated_at", { ascending: false }),
          (supabase as any).from("attendance_justifications").select("id, status, subject_id, student_id"),
          (supabase as any).from("subjects").select("id, name").order("name"),
          (supabase as any).from("profiles").select("id, full_name").order("full_name"),
        ]);

      const subMap = Object.fromEntries((subs || []).map((s: any) => [s.id, s.name]));
      const profMap = Object.fromEntries((profs || []).map((p: any) => [p.id, p.full_name]));
      const sessMap = Object.fromEntries((sessions || []).map((s: any) => [s.id, s]));

      return {
        sessions: sessions || [],
        attendance: (att || []).map((a: any) => ({
          ...a,
          subjectName: subMap[a.subject_id] || "Disciplina",
          studentName: profMap[a.student_id] || "Estudante",
          sessionTitle: sessMap[a.class_session_id]?.title || "Aula",
        })),
        justifications: just || [],
        subjects: subs || [],
        students: profs || [],
      };
    },
  });

  const filteredAttendance = (attendanceOverview?.attendance || []).filter((a: any) => {
    if (subjectFilter !== "all" && a.subject_id !== subjectFilter) return false;
    if (studentFilter !== "all" && a.student_id !== studentFilter) return false;
    return true;
  });

  const completed = results.filter((r) => r.status === "completed");
  const passRate = completed.length > 0
    ? Math.round((completed.filter((r) => r.score && r.max_score && r.score >= r.max_score * 0.5).length / completed.length) * 100)
    : 0;

  const scoreRanges = [
    { range: "0-20%", count: 0 }, { range: "20-40%", count: 0 }, { range: "40-60%", count: 0 },
    { range: "60-80%", count: 0 }, { range: "80-100%", count: 0 },
  ];
  completed.forEach(r => {
    const pct = (r.score || 0) / (r.max_score || 1) * 100;
    if (pct < 20) scoreRanges[0].count++;
    else if (pct < 40) scoreRanges[1].count++;
    else if (pct < 60) scoreRanges[2].count++;
    else if (pct < 80) scoreRanges[3].count++;
    else scoreRanges[4].count++;
  });

  return (
    <DashboardLayout role="admin">
      <PageHeader title="Estatísticas Globais" subtitle="Análise estatística e métricas de desempenho da plataforma" />

      {/* KPI Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <motion.div {...fadeUp(0)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Utilizadores</p>
                <p className="text-3xl font-heading font-bold mt-1 text-blue-600">{userCount.toLocaleString()}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-600">
                <Users className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.05)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Cursos Ativos</p>
                <p className="text-3xl font-heading font-bold mt-1 text-violet-600">{courseCount}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-violet-500/10 flex items-center justify-center text-violet-600">
                <BookOpen className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.1)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Taxa Aprovação</p>
                <p className="text-3xl font-heading font-bold mt-1 text-emerald-600">{passRate}%</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                <Award className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.15)}>
          <Card className="border-0 shadow-elevated hover:shadow-glow transition-all">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Exames Concluídos</p>
                <p className="text-3xl font-heading font-bold mt-1 text-amber-600">{completed.length}</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-600">
                <TrendingUp className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <motion.div {...fadeUp(0.2)}>
          <Card className="shadow-card h-full">
            <CardHeader className="pb-2 border-b">
              <CardTitle className="font-heading text-base flex items-center gap-2">
                <PieIcon className="h-5 w-5 text-secondary" />
                Distribuição de Inscrições por Curso
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              {courseDistribution.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
                  <PieIcon className="h-10 w-10 opacity-30" />
                  <p className="text-sm">Sem dados de inscrições registrados.</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <PieChart>
                    <Pie data={courseDistribution} cx="50%" cy="50%" outerRadius={95} dataKey="value" label={({ name, pct }) => `${name} (${pct}%)`}>
                      {courseDistribution.map((_, i) => <Cell key={i} fill={chartPalette[i % chartPalette.length]} />)}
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
              )}
            </CardContent>
          </Card>
        </motion.div>

        <motion.div {...fadeUp(0.25)}>
          <Card className="shadow-card h-full">
            <CardHeader className="pb-2 border-b">
              <CardTitle className="font-heading text-base flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-secondary" />
                Distribuição de Notas dos Exames
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              {completed.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
                  <BarChart3 className="h-10 w-10 opacity-30" />
                  <p className="text-sm">Sem dados de exames concluídos.</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={scoreRanges}>
                    <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "8px",
                        color: "hsl(var(--popover-foreground))",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="count" fill={chartPalette[0]} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
      {/* Assiduidade por Disciplina e Estudante */}
      <motion.div {...fadeUp(0.3)} className="mt-6">
        <Card className="shadow-card">
          <CardHeader className="pb-3 border-b flex flex-wrap flex-row items-center justify-between gap-3">
            <CardTitle className="font-heading text-base flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-primary" />
              Assiduidade & Justificações nas Aulas Síncronas
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="h-8 rounded-md border bg-background px-2.5 text-xs"
              >
                <option value="all">Todas as disciplinas</option>
                {(attendanceOverview?.subjects || []).map((s: any) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={studentFilter}
                onChange={(e) => setStudentFilter(e.target.value)}
                className="h-8 rounded-md border bg-background px-2.5 text-xs"
              >
                <option value="all">Todos os estudantes</option>
                {(attendanceOverview?.students || []).map((st: any) => (
                  <option key={st.id} value={st.id}>{st.full_name}</option>
                ))}
              </select>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground">Sessões Realizadas</p>
                <p className="text-xl font-bold mt-0.5">
                  {(attendanceOverview?.sessions || []).filter((s: any) => s.status === "concluida").length}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground">Registos Filtrados</p>
                <p className="text-xl font-bold mt-0.5">{filteredAttendance.length}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground">Justificações Pendentes</p>
                <p className="text-xl font-bold text-amber-600 mt-0.5">
                  {(attendanceOverview?.justifications || []).filter((j: any) => j.status === "pending").length}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-muted-foreground">Justificações Aprovadas</p>
                <p className="text-xl font-bold text-emerald-600 mt-0.5">
                  {(attendanceOverview?.justifications || []).filter((j: any) => j.status === "approved").length}
                </p>
              </div>
            </div>

            {filteredAttendance.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">
                Sem registos de presença para os filtros selecionados.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-muted/40">
                      <th className="text-left p-2.5 font-medium text-muted-foreground">Estudante</th>
                      <th className="text-left p-2.5 font-medium text-muted-foreground">Disciplina</th>
                      <th className="text-left p-2.5 font-medium text-muted-foreground">Aula</th>
                      <th className="text-center p-2.5 font-medium text-muted-foreground">Duração</th>
                      <th className="text-center p-2.5 font-medium text-muted-foreground">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAttendance.slice(0, 25).map((r: any) => {
                      const meta = ATTENDANCE_STATUS_META[r.status as keyof typeof ATTENDANCE_STATUS_META] || ATTENDANCE_STATUS_META.absent;
                      return (
                        <tr key={r.id} className="border-b last:border-0">
                          <td className="p-2.5 font-medium">{r.studentName}</td>
                          <td className="p-2.5">{r.subjectName}</td>
                          <td className="p-2.5">{r.sessionTitle}</td>
                          <td className="p-2.5 text-center">{r.duration_minutes ? `${r.duration_minutes} min` : "—"}</td>
                          <td className="p-2.5 text-center">
                            <Badge variant="outline" className={`text-[10px] ${meta.badgeClass}`}>
                              {meta.label}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>
    </DashboardLayout>
  );
}

