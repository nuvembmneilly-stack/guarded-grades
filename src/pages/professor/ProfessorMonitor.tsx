import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Monitor, AlertTriangle, RefreshCw, ShieldCheck, ShieldAlert, Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

export default function ProfessorMonitor() {
  const { user } = useAuth();

  const { data: activeExams = [], isLoading, refetch } = useQuery({
    queryKey: ["prof-monitor", user?.id],
    queryFn: async () => {
      const { data: subjects } = await (supabase as any)
        .from("subjects")
        .select("id, name")
        .eq("professor_id", user!.id);
      if (!subjects?.length) return [];

      const { data: tests } = await (supabase as any)
        .from("tests")
        .select("id, title, subjects(name)")
        .in("subject_id", subjects.map((s: any) => s.id))
        .eq("is_secure", true);
      if (!tests?.length) return [];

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

        // Buscar fotos mais recentes de cada estudante para ver a percentagem de correspondência facial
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
          students: examResults.map((r: any) => ({
            id: r.id,
            studentId: r.student_id,
            name: profileMap[r.student_id] || "Estudante",
            status: r.status || "completed",
            alerts: r.tab_switches || 0,
            score: r.score,
            maxScore: r.max_score,
            completedAt: r.completed_at || r.finished_at,
            faceScore: faceMap[r.student_id]?.score ?? null,
            faceStatus: faceMap[r.student_id]?.status || "matched",
          })),
        });
      }
      return results;
    },
    enabled: !!user,
    refetchInterval: 10000,
  });

  const totalStudents = activeExams.reduce((acc: number, e: any) => acc + e.students.length, 0);
  const totalAlerts = activeExams.reduce((acc: number, e: any) =>
    acc + e.students.reduce((a: number, s: any) => a + (s.alerts || 0), 0), 0);
  const totalIdentityAlerts = activeExams.reduce((acc: number, e: any) =>
    acc + e.students.reduce((a: number, s: any) => a + (s.faceStatus === "mismatch" || s.faceStatus === "warning" ? 1 : 0), 0), 0);

  return (
    <DashboardLayout role="professor">
      <PageHeader
        title="Monitoramento em Tempo Real"
        subtitle="Acompanhar progresso, saídas de aba e validação facial da IA"
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2">
            <RefreshCw className="h-4 w-4" /> Atualizar
          </Button>
        }
      />

      {/* Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">{activeExams.length}</p>
            <p className="text-xs text-muted-foreground mt-1">Exames Ativos</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold">{totalStudents}</p>
            <p className="text-xs text-muted-foreground mt-1">Estudantes em Prova</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className={`text-2xl font-bold ${totalAlerts > 0 ? "text-red-600" : "text-emerald-600"}`}>{totalAlerts}</p>
            <p className="text-xs text-muted-foreground mt-1">Saídas de Aba</p>
          </CardContent>
        </Card>
        <Card className={totalIdentityAlerts > 0 ? "border-red-300 bg-red-50/50" : ""}>
          <CardContent className="p-4 text-center">
            <p className={`text-2xl font-bold ${totalIdentityAlerts > 0 ? "text-red-600" : "text-emerald-600"}`}>
              {totalIdentityAlerts}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Alertas de Identidade</p>
          </CardContent>
        </Card>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">A carregar monitoramento...</p>}
      {!isLoading && activeExams.length === 0 && (
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground">
            Nenhum exame com atividade registada de momento.
          </CardContent>
        </Card>
      )}

      {(activeExams as any[]).map((exam: any) => (
        <Card key={exam.id} className="mb-6 border-border/60">
          <CardHeader className="pb-3">
            <CardTitle className="font-heading flex items-center gap-2 text-base">
              <Monitor className="h-5 w-5 text-secondary" />
              {exam.title}
              {exam.subjects?.name && <Badge variant="secondary" className="text-[10px]">{exam.subjects?.name}</Badge>}
              <Badge variant="outline" className="text-[10px] ml-auto">{exam.students.length} estudantes</Badge>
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
                        <Badge
                          variant={
                            s.status === "terminated" ? "destructive" :
                            s.status === "completed" ? "outline" : "secondary"
                          }
                          className="text-[9px] mt-0.5"
                        >
                          {s.status === "in_progress" ? "🔴 Em progresso" :
                           s.status === "completed" ? "✅ Concluído" : "⛔ Encerrado"}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  {/* Indicadores de Segurança */}
                  <div className="space-y-2 text-xs pt-1 border-t border-slate-200/60">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <AlertTriangle className={`h-3.5 w-3.5 ${s.alerts > 0 ? "text-red-500" : "text-slate-400"}`} />
                        Saídas da Aba:
                      </span>
                      <span className={`font-semibold ${s.alerts > 0 ? "text-red-600" : "text-slate-700"}`}>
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
                          🎯 {s.faceScore}% Match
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
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}
    </DashboardLayout>
  );
}