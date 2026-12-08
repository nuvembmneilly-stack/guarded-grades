import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, BookOpen, Award, TrendingUp, BarChart3, PieChart as PieIcon } from "lucide-react";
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
    </DashboardLayout>
  );
}

