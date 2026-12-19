import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { 
  Monitor, 
  AlertTriangle, 
  RefreshCw, 
  ShieldCheck, 
  ShieldAlert, 
  Camera, 
  HelpCircle, 
  Sparkles, 
  CheckCircle2, 
  ExternalLink,
  Trash2,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { ExamProctoringReportModal } from "@/components/exam/ExamProctoringReportModal";
import { useToast } from "@/hooks/use-toast";
import { authorizeStudentRetake } from "@/lib/assessmentRetakeService";

export default function ProfessorMonitor() {
  const { user, roles } = useAuth();
  const { toast } = useToast();
  const [selectedStudentReport, setSelectedStudentReport] = useState<{
    studentId: string;
    testId: string;
    studentName: string;
    testTitle: string;
  } | null>(null);
  const [retakingKey, setRetakingKey] = useState<string | null>(null);

  const handleQuickRetake = async (
    studentId: string,
    testId: string,
    studentName: string,
    testTitle: string
  ) => {
    const key = `${testId}_${studentId}`;
    setRetakingKey(key);
    try {
      await authorizeStudentRetake({
        studentId,
        testId,
        reason: "Repetição autorizada diretamente no monitor de exames",
      });
      toast({
        title: "Repetição autorizada",
        description: `${studentName} já pode repetir "${testTitle}".`,
      });
      refetch();
    } catch (err: any) {
      toast({
        title: "Erro ao mandar repetir",
        description: err?.message || "Não foi possível autorizar a repetição.",
        variant: "destructive",
      });
    } finally {
      setRetakingKey((curr) => (curr === key ? null : curr));
    }
  };

  const { data: activeExams = [], isLoading, refetch } = useQuery({
    queryKey: ["prof-monitor", user?.id, roles.includes("admin")],
    queryFn: async () => {
      const isAdmin = roles.includes("admin");
      // 1. Carregar disciplinas atribuídas ou todas (se admin)
      let subjects: any[] = [];
      if (isAdmin) {
        const { data: allSubs } = await (supabase as any).from("subjects").select("id, name");
        subjects = allSubs || [];
      } else {
        const { data: profSubs } = await (supabase as any)
          .from("subjects")
          .select("id, name")
          .eq("professor_id", user!.id);
        subjects = profSubs || [];
        if (subjects.length === 0) {
          const { data: allSubs } = await (supabase as any).from("subjects").select("id, name");
          subjects = allSubs || [];
        }
      }

      if (!subjects?.length) return [];

      // 2. Carregar testes e exames vinculados às disciplinas
      const subIds = subjects.map((s: any) => s.id);
      let query = (supabase as any)
        .from("tests")
        .select("id, title, is_secure, subjects(name)");

      if (subIds.length > 0 && !roles.includes("admin")) {
        query = query.in("subject_id", subIds);
      }

      const { data: tests, error: testErr } = await query;
      if (testErr || !tests?.length) return [];

      const results = [];
      for (const test of tests) {
        const { data: examResults } = await (supabase as any)
          .from("exam_results")
          .select("*")
          .eq("test_id", test.id)
          .order("started_at", { ascending: false });

        if (!examResults?.length) continue;

        // Buscar perfis dos estudantes
        const studentIds = examResults.map((r: any) => r.student_id);
        const { data: profiles } = await (supabase as any)
          .from("profiles")
          .select("id, full_name")
          .in("id", studentIds);
        const profileMap: Record<string, string> = {};
        (profiles || []).forEach((p: any) => { profileMap[p.id] = p.full_name; });

        // Buscar fotos mais recentes de cada estudante
        const { data: photos } = await (supabase as any)
          .from("exam_photos")
          .select("student_id, similarity_score, match_status, captured_at")
          .eq("test_id", test.id)
          .order("captured_at", { ascending: false });

        const faceMap: Record<string, { score: number; status: string }> = {};
        (photos || []).forEach((p: any) => {
          if (!faceMap[p.student_id]) {
            faceMap[p.student_id] = {
              score: p.similarity_score ?? 100,
              status: p.match_status || "matched",
            };
          }
        });

        results.push({
          ...test,
          students: examResults.map((r: any) => {
            const localKey = `verdict_${r.student_id}_${test.id}`;
            let storedVerdict: string | null = null;
            try {
              const item = window.localStorage.getItem(localKey);
              if (item) {
                const parsed = JSON.parse(item);
                storedVerdict = parsed.verdict;
              }
            } catch {}

            const activeStatus = storedVerdict || r.status || "completed";

            return {
              id: r.id,
              studentId: r.student_id,
              name: profileMap[r.student_id] || "Estudante",
              status: activeStatus,
              verdict: storedVerdict || (r.status === "invalidated" ? "invalidated" : r.status === "requires_info" ? "requires_info" : r.status === "approved" ? "approved" : null),
              alerts: r.tab_switches || 0,
              score: r.score,
              maxScore: r.max_score,
              completedAt: r.completed_at || r.finished_at,
              faceScore: faceMap[r.student_id]?.score ?? null,
              faceStatus: faceMap[r.student_id]?.status || "matched",
            };
          }),
        });
      }
      return results;
    },
    enabled: !!user,
    refetchInterval: 8000,
  });

  // Escuta em tempo real para mudanças nas sessões de exame e fotos capturadas
  useEffect(() => {
    const channel = supabase
      .channel("prof-monitor-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "exam_results" }, () => {
        refetch();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "exam_photos" }, () => {
        refetch();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [refetch]);

  // Função para criar uma sessão de teste/demonstração e comprovar o funcionamento
  const handleCreateDemoSession = async () => {
    try {
      // 1. Procurar ou pegar um teste existente
      const { data: testList } = await (supabase as any)
        .from("tests")
        .select("id, title")
        .limit(1);

      if (!testList || testList.length === 0) {
        toast({
          title: "Nenhum teste criado",
          description: "Crie primeiro um teste ou exame em 'Avaliações' ou 'Exames'.",
          variant: "destructive",
        });
        return;
      }

      const demoTest = testList[0];

      // 2. Inserir ou atualizar resultado de demonstração
      await (supabase as any).from("exam_results").upsert({
        student_id: user!.id,
        test_id: demoTest.id,
        status: "in_progress",
        started_at: new Date().toISOString(),
        tab_switches: 1,
        score: null,
        max_score: 5,
      }, { onConflict: "student_id,test_id" });

      // 3. Inserir foto de teste
      await (supabase as any).from("exam_photos").insert({
        student_id: user!.id,
        test_id: demoTest.id,
        photo_url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80",
        photo_path: "demo-photo.jpg",
        similarity_score: 94,
        match_status: "matched",
      });

      // 4. Inserir log de proctoring de exemplo
      await (supabase as any).from("activity_logs").insert({
        user_id: user!.id,
        action: "tab_switch",
        details: {
          test_id: demoTest.id,
          count: 1,
          max_tab_switches: 3,
          description: "Saída de aba detetada (demonstração de monitorização)",
        },
      });

      await refetch();
      toast({
        title: "Sessão de Demonstração Ativada!",
        description: "Apareceu o cartão do aluno em direto. Pode testar o botão 'Consultar Relatório'.",
      });
    } catch (e: any) {
      toast({ title: "Erro ao gerar demo", description: e.message, variant: "destructive" });
    }
  };

  const handleClearDemoSession = async () => {
    try {
      await (supabase as any).from("exam_results").delete().eq("student_id", user!.id);
      await (supabase as any).from("exam_photos").delete().eq("student_id", user!.id);
      await refetch();
      toast({ title: "Dados de demonstração removidos." });
    } catch (e: any) {
      toast({ title: "Erro ao limpar", description: e.message, variant: "destructive" });
    }
  };

  const totalStudents = activeExams.reduce((acc: number, e: any) => acc + e.students.length, 0);
  const totalAlerts = activeExams.reduce((acc: number, e: any) =>
    acc + e.students.reduce((a: number, s: any) => a + (s.alerts || 0), 0), 0);
  const totalIdentityAlerts = activeExams.reduce((acc: number, e: any) =>
    acc + e.students.reduce((a: number, s: any) => a + (s.faceStatus === "mismatch" || s.faceStatus === "warning" ? 1 : 0), 0), 0);

  return (
    <DashboardLayout role="professor">
      <PageHeader
        title="Monitoramento em Tempo Real"
        subtitle="Supervisão ao vivo de testes e exames, deteção de saídas de aba e validação facial da IA"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2">
              <RefreshCw className="h-4 w-4" /> Atualizar
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={handleCreateDemoSession}
              className="gap-1.5 text-xs bg-teal-50 border border-teal-300 text-teal-800 hover:bg-teal-100"
            >
              <Sparkles className="h-3.5 w-3.5 text-teal-600" /> Testar / Simular Aluno
            </Button>
            {totalStudents > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={handleClearDemoSession}
                className="text-xs text-muted-foreground hover:text-destructive"
                title="Limpar registos de teste"
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" /> Limpar
              </Button>
            )}
          </div>
        }
      />

      {/* Guia explicativo de como comprovar */}
      <div className="p-4 rounded-xl bg-blue-50/80 border border-blue-200 mb-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-blue-950">
        <div className="flex items-start gap-3">
          <HelpCircle className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h4 className="text-sm font-semibold">Como funciona e como comprovar a monitorização:</h4>
            <p className="text-xs text-blue-800 leading-relaxed">
              <strong>1. Em Tempo Real:</strong> Quando um aluno clica em "Iniciar Avaliação", o estado passa imediatamente para <strong>"Em progresso"</strong> com captura da foto da webcam.<br />
              <strong>2. Deteção Anti-Cola:</strong> Se o aluno trocar de aba ou janela, o contador de saídas sobe automaticamente (ex: <strong>1/3</strong>) e tira foto com registo de horário.<br />
              <strong>3. Parecer Pedagógico:</strong> Clique em <strong>"Consultar Relatório (Análise Humana)"</strong> em qualquer aluno para comparar a foto de perfil com as fotos da prova e emitir parecer (Aprovar ou Anular).
            </p>
          </div>
        </div>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">{activeExams.length}</p>
            <p className="text-xs text-muted-foreground mt-1">Avaliações Ativas</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">{totalStudents}</p>
            <p className="text-xs text-muted-foreground mt-1">Estudantes em Monitorização</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className={`text-2xl font-bold ${totalAlerts > 0 ? "text-amber-600" : "text-emerald-600"}`}>{totalAlerts}</p>
            <p className="text-xs text-muted-foreground mt-1">Total de Saídas de Aba</p>
          </CardContent>
        </Card>
        <Card className={totalIdentityAlerts > 0 ? "border-red-300 bg-red-50/50" : ""}>
          <CardContent className="p-4 text-center">
            <p className={`text-2xl font-bold ${totalIdentityAlerts > 0 ? "text-red-600" : "text-emerald-600"}`}>
              {totalIdentityAlerts}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Alertas Faciais de Identidade</p>
          </CardContent>
        </Card>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">A carregar monitoramento em direto...</p>}
      {!isLoading && activeExams.length === 0 && (
        <Card className="border-dashed border-2">
          <CardContent className="p-12 text-center space-y-3">
            <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
              <Monitor className="h-6 w-6" />
            </div>
            <h3 className="text-base font-semibold text-slate-800">Nenhum estudante a realizar avaliações neste momento</h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Assim que um estudante iniciar qualquer teste ou exame, a sessão aparecerá aqui em tempo real com indicador de presença, câmera facial e alertas de anti-cola.
            </p>
            <div className="pt-2">
              <Button onClick={handleCreateDemoSession} className="gradient-accent text-white gap-2 text-xs">
                <Sparkles className="h-4 w-4" /> Simular Sessão de Aluno Agora
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {(activeExams as any[]).map((exam: any) => (
        <Card key={exam.id} className="mb-6 border-border/60">
          <CardHeader className="pb-3">
            <CardTitle className="font-heading flex items-center gap-2 text-base">
              <Monitor className="h-5 w-5 text-teal-600" />
              {exam.title}
              {exam.subjects?.name && <Badge variant="secondary" className="text-[10px]">{exam.subjects?.name}</Badge>}
              <Badge variant="outline" className="text-[10px] ml-auto">{exam.students.length} estudante(s)</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {exam.students.map((s: any, i: number) => (
                <div
                  key={i}
                  className={`p-4 rounded-xl border transition-all ${
                    s.alerts >= 3 || s.faceStatus === "mismatch"
                      ? "border-red-400 bg-red-50/70 shadow-sm"
                      : s.alerts > 0 || s.faceStatus === "warning"
                      ? "border-amber-300 bg-amber-50/60"
                      : "bg-card border-border hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar className="h-9 w-9 border shrink-0">
                        <AvatarFallback className="bg-primary text-primary-foreground text-xs font-bold">
                          {s.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold truncate">{s.name}</h4>
                        <div className="flex flex-wrap gap-1 mt-1">
                          <Badge
                            variant={
                              s.status === "terminated" || s.verdict === "invalidated" ? "destructive" :
                              s.status === "completed" || s.verdict === "approved" ? "outline" :
                              s.status === "retake_authorized" ? "default" : "secondary"
                            }
                            className="text-[9px]"
                          >
                            {s.status === "in_progress" ? "Em progresso" :
                             s.status === "retake_authorized" ? "Repetição Autorizada" :
                             s.status === "completed" ? "Concluído" : "Encerrado"}
                          </Badge>
                          {s.verdict && (
                            <Badge
                              className={`text-[9px] font-bold ${
                                s.verdict === "invalidated"
                                  ? "bg-red-600 text-white"
                                  : s.verdict === "requires_info"
                                  ? "bg-amber-500 text-white"
                                  : "bg-emerald-600 text-white"
                              }`}
                            >
                              {s.verdict === "invalidated" ? "Prova Anulada" :
                               s.verdict === "requires_info" ? "Requer Esclarecimento" : "Aprovado"}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Indicadores de Segurança */}
                  <div className="space-y-2 text-xs pt-1 border-t border-slate-200/60">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <AlertTriangle className={`h-3.5 w-3.5 ${s.alerts > 0 ? "text-amber-500" : "text-slate-400"}`} />
                        Saídas da Aba:
                      </span>
                      <span className={`font-semibold ${s.alerts >= 3 ? "text-red-600 font-bold" : s.alerts > 0 ? "text-amber-600" : "text-slate-700"}`}>
                        {s.alerts} / 3
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <ShieldCheck className="h-3.5 w-3.5 text-blue-500" />
                        Identidade IA:
                      </span>
                      {s.faceScore !== null ? (
                        <Badge
                          className={`text-[9px] font-bold ${
                            s.faceStatus === "mismatch"
                              ? "bg-red-600 text-white"
                              : s.faceStatus === "warning"
                              ? "bg-amber-500 text-white"
                              : "bg-emerald-100 text-emerald-800 border-emerald-300"
                          }`}
                        >
                          {s.faceScore}% Match
                        </Badge>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">Sem fotos</span>
                      )}
                    </div>

                    {s.score !== null && s.maxScore > 0 && (
                      <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                        <span className="text-muted-foreground">Resultado:</span>
                        <span className="font-bold text-emerald-700">
                          {((s.score / s.maxScore) * 20).toFixed(1)} / 20 val.
                        </span>
                      </div>
                    )}

                    <div className="flex flex-col gap-1.5 mt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full text-xs font-semibold gap-1.5 border-slate-300 hover:bg-slate-100"
                        onClick={() =>
                          setSelectedStudentReport({
                            studentId: s.studentId,
                            testId: exam.id,
                            studentName: s.name,
                            testTitle: exam.title,
                          })
                        }
                      >
                        Consultar Relatório (Análise Humana)
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={retakingKey === `${exam.id}_${s.studentId}`}
                        className="w-full text-xs font-semibold gap-1.5"
                        onClick={() => handleQuickRetake(s.studentId, exam.id, s.name, exam.title)}
                      >
                        <RotateCcw className={`h-3.5 w-3.5 ${retakingKey === `${exam.id}_${s.studentId}` ? "animate-spin" : ""}`} />
                        {retakingKey === `${exam.id}_${s.studentId}` ? "A autorizar..." : "Mandar Repetir"}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}

      {/* Modal de Relatório de Eventos Suspeitos para Análise Humana */}
      {selectedStudentReport && (
        <ExamProctoringReportModal
          open={!!selectedStudentReport}
          onOpenChange={(open) => !open && setSelectedStudentReport(null)}
          studentId={selectedStudentReport.studentId}
          testId={selectedStudentReport.testId}
          studentName={selectedStudentReport.studentName}
          testTitle={selectedStudentReport.testTitle}
          onRetakeAuthorized={() => refetch()}
        />
      )}
    </DashboardLayout>
  );
}
