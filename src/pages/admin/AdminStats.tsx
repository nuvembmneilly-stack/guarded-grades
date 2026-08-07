import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader, StatsCard } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, BookOpen, Award, TrendingUp } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell } from "recharts";

const COLORS = ["hsl(175, 60%, 40%)", "hsl(217, 71%, 25%)", "hsl(37, 95%, 55%)", "hsl(205, 80%, 50%)", "hsl(152, 60%, 42%)"];

export default function AdminStats() {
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

  // Score distribution chart data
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
      <PageHeader title="Estatísticas" subtitle="Análise detalhada da plataforma" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatsCard title="Total Utilizadores" value={userCount.toLocaleString()} icon={Users} variant="primary" />
        <StatsCard title="Cursos Ativos" value={courseCount.toString()} icon={BookOpen} />
        <StatsCard title="Taxa Aprovação" value={`${passRate}%`} icon={Award} variant="secondary" />
        <StatsCard title="Exames Realizados" value={completed.length.toString()} icon={TrendingUp} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="font-heading">Distribuição por Curso</CardTitle></CardHeader>
          <CardContent>
            {courseDistribution.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem dados de inscrições.</p>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie data={courseDistribution} cx="50%" cy="50%" outerRadius={90} dataKey="value" label={({ name, pct }) => `${name} (${pct}%)`}>
                    {courseDistribution.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="font-heading">Distribuição de Notas</CardTitle></CardHeader>
          <CardContent>
            {completed.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem dados de exames.</p>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={scoreRanges}>
                  <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="hsl(175, 60%, 40%)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
