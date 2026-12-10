import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BookOpen } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { SubjectLmsWorkspace } from "@/components/lms/SubjectLmsWorkspace";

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
      <PageHeader
        title="Minhas Disciplinas"
        subtitle="Navegação LMS completa por disciplina: temas, recursos, fóruns, sessões online e progresso"
      />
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
        <div className="space-y-5">
          {/* Seletor rápido de disciplinas */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {subjects.map((s: any) => {
              const active = selectedSubjectId === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedSubjectId(s.id);
                    navigate(`/student/subjects?subject=${s.id}`, { replace: true });
                  }}
                  className={`shrink-0 rounded-xl border px-3.5 py-2 text-left transition-all flex items-center gap-2.5 ${
                    active
                      ? "border-primary bg-primary/10 text-primary shadow-sm"
                      : "bg-card hover:bg-muted/60 text-foreground"
                  }`}
                >
                  <BookOpen className="h-4 w-4 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold leading-tight">{s.name}</p>
                    <p className="text-[10px] text-muted-foreground">{s.courseName}</p>
                  </div>
                  <Badge variant={active ? "default" : "secondary"} className="text-[10px] ml-1">
                    {s.moduleCount}
                  </Badge>
                </button>
              );
            })}
          </div>

          {selectedSubject ? (
            <SubjectLmsWorkspace subjectId={selectedSubject.id} canEdit={false} />
          ) : (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground">
                Seleciona uma disciplina para ver os conteúdos.
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </DashboardLayout>
  );
}