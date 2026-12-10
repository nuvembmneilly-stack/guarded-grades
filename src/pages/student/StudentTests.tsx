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

export default function StudentTests() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data: tests = [], isLoading } = useQuery({
    queryKey: ["student-tests", user?.id],
    queryFn: async () => {
      const { data: enrollments } = await (supabase as any)
        .from("enrollments")
        .select("subject_id")
        .eq("student_id", user!.id);
      if (!enrollments?.length) return [];
      const subIds = enrollments.map((e: any) => e.subject_id).filter(Boolean);
      if (!subIds.length) return [];
      const { data } = await (supabase as any)
        .from("tests")
        .select("*, subjects(name), questions(id, title, question_text, question_type, points, question_options(id, text, option_text, is_correct))")
        .in("subject_id", subIds)
        .order("created_at", { ascending: false });
      return (data || []).map((t: any) => ({
        ...t,
        questionCount: t.questions?.length || 0,
      }));
    },
    enabled: !!user,
  });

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
        {(tests as any[]).map((t: any) => (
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
                  <Badge variant="secondary" className="text-[10px]">Disponível</Badge>
                  <Button size="sm" className="gap-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => navigate(`/student/test/${t.id}`)}>
                    <PenTool className="h-3 w-3" /> Iniciar Teste
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </DashboardLayout>
  );
}