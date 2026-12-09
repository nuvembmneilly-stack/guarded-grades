import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { StatsCard, PageHeader } from "@/components/dashboard/StatsCard";
import { BookOpen, Award, ClipboardList, CheckCircle2, Clock, Calendar, Search, Sparkles, ArrowRight, GraduationCap, AlertTriangle, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { motion } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { getUpcomingTimelineItems, sortSubjectsByLastAccess } from "@/lib/studentDashboard";
import { fetchStudentAcademicOverviews } from "@/lib/curriculumService";
import { ReferencePhotoUpload } from "@/components/auth/ReferencePhotoUpload";
import { useMemo, useState } from "react";

export default function StudentDashboard() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");

  const { data: enrolledSubjects = [] } = useQuery({
    queryKey: ["student-subjects", user?.id],
    queryFn: async () => {
      // 1. Buscar disciplinas puras
      const { data: allSubjects, error } = await supabase
        .from("subjects")
        .select("*")
        .order("created_at", { ascending: false });

      if (error || !allSubjects || allSubjects.length === 0) return [];

      // 2. Buscar inscrições do estudante
      let enrolledCourseIds: string[] = [];
      let enrolledSubjectIds: string[] = [];
      if (user?.id) {
        const { data: cEnroll } = await supabase
          .from("course_enrollments")
          .select("course_id")
          .eq("student_id", user.id);
        enrolledCourseIds = (cEnroll || []).map((ce: any) => ce.course_id);

        const { data: sEnroll } = await supabase
          .from("enrollments")
          .select("subject_id")
          .eq("student_id", user.id);
        enrolledSubjectIds = (sEnroll || []).map((se: any) => se.subject_id);
      }

      // 3. Mapear contagem de módulos
      const subjectIds = allSubjects.map((s: any) => s.id);
      let moduleCountMap: Record<string, number> = {};
      if (subjectIds.length) {
        const { data: modulesData } = await supabase
          .from("modules")
          .select("id, subject_id");
        (modulesData || []).forEach((m: any) => {
          moduleCountMap[m.subject_id] = (moduleCountMap[m.subject_id] || 0) + 1;
        });
      }

      // 4. Mapear nomes dos cursos
      const courseIds = [...new Set(allSubjects.map((s: any) => s.course_id).filter(Boolean))];
      let courseMap: Record<string, string> = {};
      if (courseIds.length) {
        const { data: coursesData } = await supabase
          .from("courses")
          .select("id, name")
          .in("id", courseIds);
        (coursesData || []).forEach((c: any) => { courseMap[c.id] = c.name; });
      }

      // 5. Mapear professores
      const professorIds = [...new Set(allSubjects.map((s: any) => s.professor_id).filter(Boolean))];
      const profilesMap: Record<string, string> = {};
      if (professorIds.length) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", professorIds);
        (profiles || []).forEach((profile) => {
          profilesMap[profile.id] = profile.full_name;
        });
      }

      const defaultCover = "https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=900&q=80";

      let filtered = allSubjects.filter((s: any) => {
        if (enrolledSubjectIds.includes(s.id)) return true;
        if (s.course_id && enrolledCourseIds.includes(s.course_id)) return true;
        return false;
      });

      if (filtered.length === 0) {
        filtered = allSubjects;
      }

      return filtered.map((s: any) => ({
        id: s.id,
        name: s.name,
        professor: s.professor_id ? profilesMap[s.professor_id] || "Professor" : "Professor",
        moduleCount: moduleCountMap[s.id] || 0,
        lastAccessedAt: s.created_at || null,
        block: s.course_id ? (courseMap[s.course_id] || "Bloco I") : "Bloco I",
        coverImage: (s.cover_image && s.cover_image.trim() !== "") ? s.cover_image : defaultCover,
      }));
    },
    enabled: !!user,
  });

  const { data: results = [] } = useQuery({
    queryKey: ["student-results-dash", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("exam_results")
        .select("*, tests(title, subjects(name))")
        .eq("student_id", user!.id)
        .eq("status", "completed")
        .order("finished_at", { ascending: false })
        .limit(10);
      return data || [];
    },
    enabled: !!user,
  });

  const { data: upcomingTests = [] } = useQuery({
    queryKey: ["student-upcoming", user?.id],
    queryFn: async () => {
      const subIds = enrolledSubjects.map((s: any) => s.id).filter(Boolean);
      if (!subIds.length) return [];
      const { data } = await supabase
        .from("tests")
        .select("*, subjects(name)")
        .in("subject_id", subIds)
        .order("start_date", { ascending: true })
        .limit(5);
      return data || [];
    },
    enabled: enrolledSubjects.length > 0,
  });

  const { data: academicOverviews = [] } = useQuery({
    queryKey: ["student-academic-overviews", user?.id],
    queryFn: () => fetchStudentAcademicOverviews(user!.id),
    enabled: !!user,
  });

  const primaryAcademic = academicOverviews[0] || null;

  const avgScore = primaryAcademic?.generalAverage !== null && primaryAcademic?.generalAverage !== undefined
    ? primaryAcademic.generalAverage.toFixed(1)
    : results.length > 0
    ? (results.reduce((a: number, r: any) => a + (r.score || 0), 0) / results.length).toFixed(1)
    : "—";

  const timelineItems = useMemo(() => getUpcomingTimelineItems((upcomingTests || []).map((t: any) => ({
    ...t,
    type: t.test_type === "exam" ? "assessment" : "activity",
    subjects: { name: t.subjects?.name },
  }))), [upcomingTests]);

  const filteredSubjects = useMemo(() => {
    const base = sortSubjectsByLastAccess(enrolledSubjects as any[]);
    return base.filter((subject: any) => {
      const matchesSearch = !search || subject.name?.toLowerCase().includes(search.toLowerCase());
      const matchesFilter = subjectFilter === "all" || subject.name === subjectFilter;
      return matchesSearch && matchesFilter;
    });
  }, [enrolledSubjects, search, subjectFilter]);

  const chartData = results.slice(0, 6).reverse().map((r: any) => ({
    name: r.tests?.title?.substring(0, 12) || "Teste",
    nota: r.score || 0,
    max: r.max_score || 20,
  }));

  return (
    <DashboardLayout role="student">
      <PageHeader title="Dashboard do Estudante" subtitle={`Bem-vindo(a), ${profile?.full_name || "Estudante"}`} />

      {user && (
        <div className="mb-6">
          <ReferencePhotoUpload
            userId={user.id}
            currentPhotoUrl={(profile as any)?.reference_photo_url || profile?.avatar_url}
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatsCard title="Disciplinas" value={String(enrolledSubjects.length)} icon={BookOpen} variant="primary" onClick={() => navigate("/student/subjects")} />
        <StatsCard title="Média" value={String(avgScore)} icon={Award} variant="secondary" onClick={() => navigate("/student/results")} />
        <StatsCard title="Testes Feitos" value={String(results.length)} icon={CheckCircle2} onClick={() => navigate("/student/results")} />
        <StatsCard title="Próximos" value={String(upcomingTests.length)} icon={Clock} onClick={() => navigate("/student/tests")} />
      </div>

      {primaryAcademic && (
        <Card className="mb-6 border-primary/25 shadow-card bg-card overflow-hidden">
          <div className="gradient-hero px-6 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center">
                <GraduationCap className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-heading font-bold text-base text-white">
                    {primaryAcademic.courseName}
                  </h3>
                  <Badge className="bg-white/20 text-white border border-white/25 text-[10px]">
                    {primaryAcademic.currentYear}.º / {primaryAcademic.totalYears}.º Ano Curricular
                  </Badge>
                </div>
                <p className="text-xs text-white/80">
                  Painel Inteligente de Progressão · Matrícula:{" "}
                  <strong className="uppercase">{primaryAcademic.matriculationStatus}</strong>
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5 text-xs shrink-0"
              onClick={() => navigate("/student/history")}
            >
              <TrendingUp className="h-3.5 w-3.5" /> Histórico & Repetições
            </Button>
          </div>

          <CardContent className="p-5 space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3 rounded-xl border border-border bg-muted/30 text-center">
                <p className="text-[11px] text-muted-foreground">Do Ano Atual</p>
                <p className="text-xl font-heading font-bold text-foreground">
                  {primaryAcademic.currentYearSubjects.length}
                </p>
              </div>
              <div className="p-3 rounded-xl border border-border bg-emerald-500/10 text-center">
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Concluídas</p>
                <p className="text-xl font-heading font-bold text-emerald-700 dark:text-emerald-300">
                  {primaryAcademic.completedSubjectsCount}
                </p>
              </div>
              <div className="p-3 rounded-xl border border-border bg-primary/10 text-center">
                <p className="text-[11px] text-primary">Pendentes</p>
                <p className="text-xl font-heading font-bold text-primary">
                  {primaryAcademic.pendingSubjects.length}
                </p>
              </div>
              <div className="p-3 rounded-xl border border-border bg-amber-500/10 text-center">
                <p className="text-[11px] text-amber-700 dark:text-amber-300">Em Atraso</p>
                <p className="text-xl font-heading font-bold text-amber-700 dark:text-amber-300">
                  {primaryAcademic.carryoverSubjects.length}
                </p>
              </div>
              <div className="p-3 rounded-xl border border-border bg-muted/30 text-center col-span-2 sm:col-span-1">
                <p className="text-[11px] text-muted-foreground">Conclusão</p>
                <p className="text-xl font-heading font-bold text-foreground">
                  {primaryAcademic.courseCompletionPercentage}%
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium">
                  Progresso Curricular ({primaryAcademic.completedCredits} / {primaryAcademic.totalCurriculumCredits} créditos)
                </span>
                <span className="font-bold text-primary">{primaryAcademic.courseCompletionPercentage}%</span>
              </div>
              <Progress value={primaryAcademic.courseCompletionPercentage} className="h-2.5" />
            </div>

            {primaryAcademic.carryoverSubjects.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-foreground">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Tens <strong>{primaryAcademic.carryoverSubjects.length}</strong> disciplina(s) em atraso (
                    {primaryAcademic.carryoverSubjects.map((c) => c.subjectName).join(", ")}).
                  </span>
                </div>
                <Button size="sm" variant="outline" className="h-7 text-xs shrink-0" onClick={() => navigate("/student/history")}>
                  Gerir Repetições
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="lg:col-span-2 space-y-4">
          <Card className="border shadow-card bg-card">
            <CardHeader>
              <CardTitle className="font-heading flex items-center gap-2 text-lg">
                <Sparkles className="h-5 w-5 text-primary" /> Cronograma
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col md:flex-row gap-3 mb-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input placeholder="Pesquisar disciplina" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
                </div>
                <Select value={subjectFilter} onValueChange={setSubjectFilter}>
                  <SelectTrigger className="w-full md:w-48">
                    <SelectValue placeholder="Filtrar disciplina" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas as disciplinas</SelectItem>
                    {(enrolledSubjects as any[]).map((subject: any) => (
                      <SelectItem key={subject.id} value={subject.name}>{subject.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                {timelineItems.length === 0 && <p className="text-sm text-muted-foreground">Sem atividades para os próximos 7 dias.</p>}
                {timelineItems.map((item: any) => (
                  <div key={item.id} className="flex items-center justify-between rounded-lg border bg-muted/40 p-3">
                    <div>
                      <p className="text-sm font-semibold">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{item.subjectName} · {item.kind}</p>
                    </div>
                    <Badge variant="secondary">{item.dateLabel}</Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-heading flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-secondary" /> Minhas Disciplinas
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredSubjects.length === 0 && (
                <div className="text-center py-4 col-span-full">
                  <p className="text-sm text-muted-foreground mb-2">Nenhuma disciplina encontrada.</p>
                  <button onClick={() => navigate("/student/enroll")} className="text-sm text-secondary hover:underline font-medium">
                    Inscrever-me num curso →
                  </button>
                </div>
              )}
              {filteredSubjects.map((s: any) => (
                <div key={s.id} className="overflow-hidden rounded-xl border bg-muted/30 cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate(`/student/subjects?subject=${s.id}`)}>
                  <img src={s.coverImage} alt={s.name} className="h-24 w-full object-cover" />
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold">{s.name}</h4>
                      <Badge variant="outline">{s.block || "Bloco I"}</Badge>
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{s.professor}</span>
                      <span>{s.moduleCount} módulos</span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>Módulos / Acesso</span>
                        <span>{s.moduleCount > 0 ? "Ativo" : "Disponível"}</span>
                      </div>
                      <div className="h-2 rounded-full bg-primary/15">
                        <div className="h-2 w-full rounded-full bg-primary/70" />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {chartData.length > 0 && (
            <Card className="mt-4">
              <CardHeader><CardTitle className="font-heading text-base">Desempenho Recente</CardTitle></CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={chartData}>
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="nota" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="max" fill="hsl(var(--muted))" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
        </motion.div>

        <div className="space-y-4">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
            <Card>
              <CardHeader>
                <CardTitle className="font-heading text-base flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-5 w-5 text-secondary" /> Próximas Avaliações
                  </div>
                  <Badge className="bg-emerald-500/10 text-emerald-700 border-emerald-200 text-[9px]">
                    Fotos Ativas
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {upcomingTests.length === 0 && <p className="text-xs text-muted-foreground">Sem avaliações próximas.</p>}
                {upcomingTests.map((t: any) => (
                  <div key={t.id} className="flex items-center gap-3 p-2.5 rounded-lg bg-muted/50 hover:bg-muted/80 transition-colors">
                    <ClipboardList className="h-4 w-4 text-muted-foreground" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{t.title}</p>
                      <p className="text-[10px] text-muted-foreground">{t.subjects?.name} · {t.start_date ? new Date(t.start_date).toLocaleDateString("pt") : "Sem data"}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary" className="text-[9px]">{t.test_type === "exam" ? "Exame" : "Teste"}</Badge>
                      <button
                        onClick={() => navigate(t.test_type === "exam" ? `/student/exam/${t.id}` : `/student/test/${t.id}`)}
                        className="text-[10px] px-2 py-1 bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors font-medium"
                      >
                        Entrar
                      </button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}>
            <Card>
              <CardHeader>
                <CardTitle className="font-heading text-base flex items-center gap-2">
                  <Award className="h-5 w-5 text-secondary" /> Últimos Resultados
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {results.length === 0 && <p className="text-xs text-muted-foreground">Sem resultados ainda.</p>}
                {results.slice(0, 5).map((r: any) => (
                  <div key={r.id} className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium">{r.tests?.title}</p>
                      <p className="text-[10px] text-muted-foreground">{r.tests?.subjects?.name}</p>
                    </div>
                    <span className={`text-sm font-bold ${(r.score || 0) / (r.max_score || 20) >= 0.5 ? "text-emerald-600" : "text-rose-600"}`}>
                      {r.score || 0}/{r.max_score || 20}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </div>
    </DashboardLayout>
  );
}
