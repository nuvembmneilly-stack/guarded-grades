import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BookOpen, MessageSquare, ClipboardList, Calendar, CheckCircle2, Clock3, PenTool } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export default function StudentSubjects() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);

  const { data: subjects = [], isLoading } = useQuery({
    queryKey: ["student-subjects-page", user?.id],
    queryFn: async () => {
      // 1. Buscar todas as disciplinas sem joins aninhados
      const { data: allSubjects, error: subError } = await supabase
        .from("subjects")
        .select("*")
        .order("created_at", { ascending: false });

      if (subError) {
        console.error("Erro ao buscar disciplinas:", subError);
        return [];
      }
      if (!allSubjects || allSubjects.length === 0) return [];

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
      let profileMap: Record<string, string> = {};
      if (professorIds.length) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", professorIds);
        (profiles || []).forEach((p: any) => { profileMap[p.id] = p.full_name; });
      }

      const defaultCover = "https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=900&q=80";

      // Filtrar disciplinas a que o aluno tem acesso ou listar todas para exploração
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
        description: s.description,
        courseName: s.course_id ? (courseMap[s.course_id] || "Geral") : "Geral",
        professor: s.professor_id ? (profileMap[s.professor_id] || "Professor") : "Professor",
        moduleCount: moduleCountMap[s.id] || 0,
        coverImage: (s.cover_image && s.cover_image.trim() !== "") ? s.cover_image : defaultCover,
        isEnrolled: enrolledSubjectIds.includes(s.id) || (s.course_id && enrolledCourseIds.includes(s.course_id)),
      }));
    },
    enabled: !!user,
  });

  const { data: subjectDetails = { forums: [], assessments: [], tests: [] }, isLoading: isLoadingDetails } = useQuery({
    queryKey: ["student-subject-details", selectedSubjectId],
    queryFn: async () => {
      if (!selectedSubjectId) return { forums: [], assessments: [], tests: [] };

      const [{ data: forumData }, { data: assessmentData }, { data: testData }] = await Promise.all([
        (supabase as any)
          .from("forum_posts")
          .select("id, title, content, created_at")
          .eq("subject_id", selectedSubjectId)
          .order("created_at", { ascending: false })
          .limit(5),
        (supabase as any)
          .from("self_assessments")
          .select("id, title, created_at")
          .eq("subject_id", selectedSubjectId)
          .order("created_at", { ascending: false })
          .limit(5),
        (supabase as any)
          .from("tests")
          .select("id, title, description, test_type, start_date, end_date")
          .eq("subject_id", selectedSubjectId)
          .order("start_date", { ascending: true })
          .limit(8),
      ]);

      return {
        forums: forumData || [],
        assessments: assessmentData || [],
        tests: (testData || []).map((item: any) => ({
          ...item,
          kind: item.test_type === "exam" ? "Exame" : "Teste",
        })),
      };
    },
    enabled: !!selectedSubjectId,
  });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const subjectFromUrl = params.get("subject");

    if (subjectFromUrl && subjects.some((s: any) => s.id === subjectFromUrl)) {
      setSelectedSubjectId(subjectFromUrl);
      return;
    }

    if (!selectedSubjectId && subjects.length > 0) {
      setSelectedSubjectId(subjects[0].id);
    }
  }, [location.search, selectedSubjectId, subjects]);

  const selectedSubject = subjects.find((s: any) => s.id === selectedSubjectId) || null;

  return (
    <DashboardLayout role="student">
      <PageHeader title="Minhas Disciplinas" subtitle="Entra na disciplina para ver fóruns, avaliações, testes e exames" />
      {isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar...</p>
      ) : subjects.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground space-y-4">
            <p>Nenhuma disciplina encontrada. Inscreve-te num curso para ter acesso às disciplinas.</p>
            <Button onClick={() => navigate("/student/enroll")} variant="secondary">
              Ir para Inscrição em Cursos
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[320px_minmax(0,1fr)] gap-5">
          <div className="space-y-3">
            {subjects.map((s: any) => (
              <Card
                key={s.id}
                className={`overflow-hidden cursor-pointer transition-all duration-200 border ${
                  selectedSubjectId === s.id
                    ? "border-primary ring-2 ring-primary/20 shadow-md bg-card"
                    : "hover:shadow-md hover:border-slate-300 bg-card/60"
                }`}
                onClick={() => {
                  setSelectedSubjectId(s.id);
                  navigate(`/student/subjects?subject=${s.id}`, { replace: true });
                }}
              >
                <div className="relative h-28 w-full overflow-hidden bg-slate-900">
                  <img
                    src={s.coverImage}
                    alt={s.name}
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
                  <Badge className="absolute top-2.5 right-2.5 bg-black/60 backdrop-blur-md text-white text-[10px] border-0">
                    {s.courseName}
                  </Badge>
                  <h4 className="absolute bottom-2.5 left-3 right-3 font-heading font-bold text-sm text-white drop-shadow-sm truncate">
                    {s.name}
                  </h4>
                </div>
                <CardContent className="p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="truncate max-w-[150px]">👨‍🏫 {s.professor}</span>
                    <span>📚 {s.moduleCount} módulos</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <Badge variant={selectedSubjectId === s.id ? "default" : "secondary"} className="text-[10px]">
                      {selectedSubjectId === s.id ? "Selecionada" : "Ver Conteúdos"}
                    </Badge>
                    <span className="text-[10px] text-emerald-600 font-medium">Ativa</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div>
            {selectedSubject ? (
              <div className="space-y-4">
                <Card className="overflow-hidden border-0 shadow-md">
                  <div className="relative h-44 w-full bg-slate-950">
                    <img
                      src={selectedSubject.coverImage}
                      alt={selectedSubject.name}
                      className="h-full w-full object-cover opacity-80"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent" />
                    <div className="absolute bottom-4 left-6 right-6 space-y-1.5 text-white">
                      <div className="flex items-center gap-2">
                        <Badge className="bg-rose-500 hover:bg-rose-600 text-white text-[10px] border-0">
                          {selectedSubject.courseName}
                        </Badge>
                        <Badge variant="outline" className="border-white/30 text-white text-[10px]">
                          👨‍🏫 {selectedSubject.professor}
                        </Badge>
                      </div>
                      <h3 className="text-2xl font-bold font-heading text-white">{selectedSubject.name}</h3>
                      <p className="text-xs text-slate-200 line-clamp-2 max-w-2xl">
                        {selectedSubject.description || "Esta disciplina reúne conteúdos, módulos, fóruns e avaliações."}
                      </p>
                    </div>
                  </div>
                  <CardContent className="p-4 bg-white flex flex-wrap gap-4 text-xs text-muted-foreground border-t">
                    <span className="flex items-center gap-1.5 font-medium text-slate-700">
                      <Calendar className="h-4 w-4 text-rose-500" /> Abertura: 01/09
                    </span>
                    <span className="flex items-center gap-1.5 font-medium text-slate-700">
                      <Clock3 className="h-4 w-4 text-amber-500" /> Fecho: 30/09
                    </span>
                    <span className="flex items-center gap-1.5 font-medium text-slate-700">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Status: Em progresso
                    </span>
                    <span className="flex items-center gap-1.5 font-medium text-slate-700 ml-auto">
                      <BookOpen className="h-4 w-4 text-blue-500" /> {selectedSubject.moduleCount} Módulos de Estudo
                    </span>
                  </CardContent>
                </Card>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-sm"><MessageSquare className="h-4 w-4 text-rose-500" /> Fóruns</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {isLoadingDetails ? (
                        <p className="text-xs text-muted-foreground">A carregar...</p>
                      ) : (subjectDetails.forums as any[]).length === 0 ? (
                        <p className="text-xs text-muted-foreground">Nenhum tópico ainda.</p>
                      ) : (
                        (subjectDetails.forums as any[]).slice(0, 3).map((forum: any) => (
                          <div key={forum.id} className="rounded-md border p-2">
                            <p className="text-xs font-medium">{forum.title}</p>
                            <p className="text-[10px] text-muted-foreground">{new Date(forum.created_at).toLocaleDateString("pt-PT")}</p>
                          </div>
                        ))
                      )}
                      <Button variant="outline" size="sm" className="mt-2" onClick={() => navigate("/student/forum")}>Abrir</Button>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-sm"><ClipboardList className="h-4 w-4 text-rose-500" /> Avaliações</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {isLoadingDetails ? (
                        <p className="text-xs text-muted-foreground">A carregar...</p>
                      ) : (subjectDetails.assessments as any[]).length === 0 ? (
                        <p className="text-xs text-muted-foreground">Sem avaliações disponíveis.</p>
                      ) : (
                        (subjectDetails.assessments as any[]).slice(0, 3).map((assessment: any) => (
                          <div key={assessment.id} className="rounded-md border p-2">
                            <p className="text-xs font-medium">{assessment.title}</p>
                            <p className="text-[10px] text-muted-foreground">{new Date(assessment.created_at).toLocaleDateString("pt-PT")}</p>
                          </div>
                        ))
                      )}
                      <Button variant="outline" size="sm" className="mt-2" onClick={() => navigate("/student/self-assessments")}>Abrir</Button>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-sm"><PenTool className="h-4 w-4 text-rose-500" /> Testes e Exames</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {isLoadingDetails ? (
                        <p className="text-xs text-muted-foreground">A carregar...</p>
                      ) : (subjectDetails.tests as any[]).length === 0 ? (
                        <p className="text-xs text-muted-foreground">Sem testes ou exames.</p>
                      ) : (
                        (subjectDetails.tests as any[]).slice(0, 3).map((test: any) => (
                          <div key={test.id} className="rounded-md border p-2">
                            <p className="text-xs font-medium">{test.title}</p>
                            <p className="text-[10px] text-muted-foreground">{test.kind} · {test.start_date ? new Date(test.start_date).toLocaleDateString("pt-PT") : "Sem data"}</p>
                          </div>
                        ))
                      )}
                      <div className="flex flex-wrap gap-2 mt-2">
                        <Button variant="outline" size="sm" onClick={() => navigate("/student/tests")}>Ver todos</Button>
                        {(subjectDetails.tests as any[]).slice(0, 3).map((test: any) => (
                          <Button
                            key={test.id}
                            size="sm"
                            onClick={() => navigate(test.test_type === "exam" ? `/student/exam/${test.id}` : `/student/test/${test.id}`)}
                          >
                            {test.test_type === "exam" ? "Fazer exame" : "Fazer teste"}
                          </Button>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            ) : (
              <Card>
                <CardContent className="p-8 text-center text-muted-foreground">Seleciona uma disciplina para ver o resumo.</CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}