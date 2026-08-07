import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ClipboardList, Clock, Shield, AlertTriangle, Camera } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

export default function StudentExams() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data: exams = [], isLoading } = useQuery({
    queryKey: ["student-exams", user?.id],
    queryFn: async () => {
      const { data: enrollments } = await supabase.from("enrollments").select("subject_id").eq("student_id", user!.id);
      if (!enrollments?.length) return [];
      const subIds = enrollments.map(e => e.subject_id);
      const { data } = await supabase
        .from("tests")
        .select("*, subjects(name)")
        .in("subject_id", subIds)
        .eq("test_type", "exam")
        .order("start_date", { ascending: true });

      const { data: results } = await supabase
        .from("exam_results")
        .select("test_id, score, max_score, status")
        .eq("student_id", user!.id);
      const resultMap = Object.fromEntries((results || []).map(r => [r.test_id, r]));

      return (data || []).map((e: any) => ({ ...e, result: resultMap[e.id] || null }));
    },
    enabled: !!user,
  });

  const getStatus = (e: any) => {
    if (e.result?.status === "completed") return "Concluído";
    if (e.result?.status === "terminated") return "Encerrado";
    const now = new Date();
    if (e.start_date && new Date(e.start_date) > now) return "Agendado";
    if (e.end_date && new Date(e.end_date) < now) return "Expirado";
    return "Disponível";
  };

  return (
    <DashboardLayout role="student">
      <PageHeader title="Exames" subtitle="Exames online com supervisão por câmera e captura de fotos em tempo real" />
      <div className="p-4 rounded-lg bg-blue-50 border border-blue-200 mb-6 flex items-start gap-3 text-blue-900">
        <Camera className="h-5 w-5 text-blue-600 mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold flex items-center gap-2">
            Supervisão e Captura de Fotos Ativa
            <Badge className="bg-emerald-600 text-white text-[9px] hover:bg-emerald-700">SUPERVISIONADO</Badge>
          </h4>
          <p className="text-xs text-blue-700 mt-1">
            Durante a realização dos exames, a webcam permanece ativa para captura contínua e periódica de fotos, registo de respostas e deteção de saída de aba (sistema anti-cola).
          </p>
        </div>
      </div>
      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar exames...</p>}
        {!isLoading && exams.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum exame disponível.</CardContent></Card>}
        {exams.map((e: any) => {
          const status = getStatus(e);
          return (
            <Card key={e.id} className="hover:shadow-elevated transition-shadow">
              <CardContent className="p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="text-sm font-semibold">{e.title}</h4>
                      <Badge className="bg-emerald-500/10 text-emerald-700 border-emerald-200 text-[9px] flex items-center gap-1">
                        <Camera className="h-3 w-3" /> Fotos Ativas
                      </Badge>
                      {e.is_secure && <Badge className="bg-success/10 text-success border-0 text-[9px]"><Shield className="h-3 w-3 mr-0.5" /> Seguro</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{e.subjects?.name} · {e.start_date ? new Date(e.start_date).toLocaleDateString("pt") : "Sem data"} · <Clock className="h-3 w-3 inline" /> {e.duration_minutes} min</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {e.result?.status === "completed" && <span className="text-sm font-bold text-success">{e.result.score}/{e.result.max_score}</span>}
                    <Badge variant={status === "Agendado" ? "default" : status === "Concluído" ? "outline" : "secondary"} className="text-[10px]">{status}</Badge>
                    {status === "Disponível" && <Button size="sm" className="gap-1 text-xs" onClick={() => navigate(`/student/exam/${e.id}`)}><ClipboardList className="h-3 w-3" /> Entrar no Exame</Button>}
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
