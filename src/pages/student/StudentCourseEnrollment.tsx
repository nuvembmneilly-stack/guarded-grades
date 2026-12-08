import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BookOpen, CheckCircle2, GraduationCap } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { executeSmartEnrollment, fetchCourseCurriculumData } from "@/lib/curriculumService";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export default function StudentCourseEnrollment() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: courses = [], isLoading } = useQuery({
    queryKey: ["all-courses"],
    queryFn: async () => {
      const { data } = await supabase.from("courses").select("*, subjects(id, name)");
      return data || [];
    },
  });

  const { data: myEnrollments = [] } = useQuery({
    queryKey: ["my-course-enrollments", user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("course_enrollments").select("course_id").eq("student_id", user!.id);
      return (data || []).map((e: any) => e.course_id);
    },
    enabled: !!user,
  });

  const enrollMutation = useMutation({
    mutationFn: async (courseId: string) => {
      try {
        const curriculumData = await fetchCourseCurriculumData(courseId);
        if (curriculumData.activePlan) {
          const result = await executeSmartEnrollment({
            studentId: user!.id,
            courseId,
            targetYear: 1,
          });
          return result;
        }
      } catch (err: any) {
        if (err?.message && !err.message.includes("schema") && !err.message.includes("does not exist")) {
          throw err;
        }
      }

      const { error } = await supabase.from("course_enrollments").insert({ student_id: user!.id, course_id: courseId });
      if (error && !error.message?.includes("duplicate")) throw error;

      // Fallback para cursos sem plano curricular configurado
      const { data: courseSubjects } = await supabase.from("subjects").select("id").eq("course_id", courseId);
      if (courseSubjects?.length) {
        const enrollRecords = courseSubjects.map((s: any) => ({
          student_id: user!.id,
          subject_id: s.id,
        }));
        await supabase.from("enrollments").insert(enrollRecords).catch(() => undefined);
      }
      return null;
    },
    onSuccess: (smartRes) => {
      queryClient.invalidateQueries({ queryKey: ["my-course-enrollments"] });
      queryClient.invalidateQueries({ queryKey: ["student-subjects"] });
      queryClient.invalidateQueries({ queryKey: ["student-subjects-page"] });
      queryClient.invalidateQueries({ queryKey: ["student-academic-overviews"] });
      toast.success(
        smartRes
          ? `Matrícula inteligente concluída no 1.º ano (${smartRes.enrolledCount} disciplina(s) associada(s))!`
          : "Inscrição realizada! Foste automaticamente inscrito(a) nas disciplinas do curso."
      );
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao inscrever no curso"),
  });

  return (
    <DashboardLayout role="student">
      <PageHeader title="Inscrição em Cursos" subtitle="Inscreve-te num curso para aceder às suas disciplinas" />
      {isLoading ? <p className="text-sm text-muted-foreground">A carregar...</p> : courses.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum curso disponível de momento.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {courses.map((c: any) => {
            const isEnrolled = myEnrollments.includes(c.id);
            return (
              <Card key={c.id} className={`transition-shadow ${isEnrolled ? "border-secondary/50 bg-secondary/5" : "hover:shadow-elevated"}`}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="h-10 w-10 rounded-lg gradient-accent flex items-center justify-center">
                      <GraduationCap className="h-5 w-5 text-secondary-foreground" />
                    </div>
                    {isEnrolled && <Badge className="bg-secondary/10 text-secondary border-0 text-[10px] gap-1"><CheckCircle2 className="h-3 w-3" /> Inscrito</Badge>}
                  </div>
                  <div>
                    <h4 className="font-heading font-semibold">{c.name}</h4>
                    {c.description && <p className="text-xs text-muted-foreground mt-1">{c.description}</p>}
                  </div>
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <BookOpen className="h-3.5 w-3.5" />
                    {c.subjects?.length || 0} disciplinas
                  </div>
                  {!isEnrolled && (
                    <Button onClick={() => enrollMutation.mutate(c.id)} disabled={enrollMutation.isPending} className="w-full" size="sm">
                      {enrollMutation.isPending ? "A inscrever..." : "Inscrever-me"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </DashboardLayout>
  );
}
