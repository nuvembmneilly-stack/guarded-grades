import { useEffect } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PenTool, Camera, Shield } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { getStudentAssessmentState } from "@/lib/examSessionHelpers";

export default function StudentTests() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data: tests = [], isLoading, refetch } = useQuery({
    queryKey: ["student-tests", user?.id],
    refetchOnMount: "always",
    queryFn: async () => {
      const { data: enrollments } = await (supabase as any)
        .from("enrollments")
        .select("subject_id")
        .eq("student_id", user!.id);
      if (!enrollments?.length) return [];
      const subIds = enrollments.map((e: any) => e.subject_id).filter(Boolean);
      if (!subIds.length) return [];
      const [{ data }, { data: results }] = await Promise.all([
        (supabase as any)
          .from("tests")
          .select("*, subjects(name), questions(id, title, question_text, question_type, points, question_options(id, text, option_text, is_correct))")
          .in("subject_id", subIds)
          .order("created_at", { ascending: false }),
        (supabase as any)
          .from("exam_results")
          .select("test_id, score, max_score, status, manual_grading_pending, retake_authorized")
          .eq("student_id", user!.id),
      ]);
      const resultMap = Object.fromEntries((results || []).map((r: any) => [r.test_id, r]));
      return (data || []).map((t: any) => ({
        ...t,
        questionCount: t.questions?.length || 0,
        result: resultMap[t.id] || null,
      }));
    },
    enabled: !!user,
  });

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`student-tests-results-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "exam_results", filter: `student_id=eq.${user.id}` },
        () => {
          refetch();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, refetch]);

  return (
    <DashboardLayout role="student">
      <PageHeader title="Testes" subtitle="Realizar testes online com supervisão por webcam e captura de fotos" />
      
      <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 mb-6 flex items-start gap-3 text-emerald-950">
        <Camera className="h-5 w-5 text-emerald-600 mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold flex items-center gap-2">
            Supervisão e Fotos Automáticas Ativadas nos Testes
            <Badge className="bg-emerald-600 text-white text-[9px]">FOTOS ATIVAS</Badge>
          </h4>
          <p className="text-xs text-emerald-800 mt-1">
            Ao iniciar um teste, a tua câmera será ativada para registo de segurança com captura periódica de fotos ao longo da avaliação.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar testes...</p>}
        {!isLoading && tests.length === 0 && (
          <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum teste disponível.</CardContent></Card>
        )}
        {(tests as any[]).map((t: any) => {
          const state = getStudentAssessmentState(t, t.result);
          return (
          <Card key={t.id} className="hover:shadow-elevated transition-shadow">
            <CardContent className="p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h4 className="text-sm font-semibold">{t.title}</h4>
                    <Badge className="bg-emerald-500/10 text-emerald-700 border-emerald-200 text-[9px] flex items-center gap-1">
                      <Camera className="h-3 w-3" /> Fotos Ativas
                    </Badge>
                    <Badge className="bg-primary/10 text-primary border-0 text-[9px] flex items-center gap-1">
                      <Shield className="h-3 w-3" /> Anti-cola
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t.subjects?.name} · {t.questionCount} perguntas · {t.duration_minutes || 30} min
                  </p>
                  {t.description && <p className="text-xs text-muted-foreground mt-1">{t.description}</p>}
                </div>
                <div className="flex items-center gap-3">
                  {state.status === "Concluído" && t.result?.max_score > 0 && (
                    <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      {t.result.score ?? 0}/{t.result.max_score}
                    </span>
                  )}
                  <Badge
                    variant={
                      state.status === "Em curso" || state.status === "Repetição Autorizada"
                        ? "default"
                        : state.status === "Concluído"
                        ? "outline"
                        : state.status === "Encerrado"
                        ? "destructive"
                        : "secondary"
                    }
                    className="text-[10px]"
                  >
                    {state.status}
                  </Badge>
                  {state.canEnter && (
                    <Button
                      size="sm"
                      className="gap-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => navigate(`/student/test/${t.id}`)}
                    >
                      <PenTool className="h-3 w-3" /> {state.isResume ? "Retomar Teste" : state.isRetakeAuthorized ? "Repetir Teste" : "Iniciar Teste"}
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
          );
        })}
      </div>
    </DashboardLayout>
  );
}