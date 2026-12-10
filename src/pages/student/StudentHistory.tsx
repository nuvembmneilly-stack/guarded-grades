import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  History,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  enrollStudentInRetakeSubject,
  fetchAcademicPeriods,
  fetchStudentAcademicOverviews,
} from "@/lib/curriculumService";
import { ATTENDANCE_STATUS_META, JUSTIFICATION_REASON_LABELS } from "@/lib/attendanceService";
import { formatMaputoDate } from "@/lib/dateTimeMaputo";
import { toast } from "sonner";

const STATUS_BADGE_MAP: Record<string, { label: string; className: string }> = {
  aprovado: {
    label: "Aprovado",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  dispensado: {
    label: "Dispensado",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  em_curso: {
    label: "Em Curso",
    className: "bg-primary/15 text-primary border-primary/30",
  },
  em_atraso: {
    label: "Em Atraso",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  },
  reprovado: {
    label: "Reprovado",
    className: "bg-destructive/15 text-destructive border-destructive/30",
  },
};

export default function StudentHistory() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedCourseIdx, setSelectedCourseIdx] = useState(0);

  const { data: overviews = [], isLoading: loadingOverviews } = useQuery({
    queryKey: ["student-academic-overviews", user?.id],
    queryFn: () => fetchStudentAcademicOverviews(user!.id),
    enabled: !!user,
  });

  const { data: periods = [] } = useQuery({
    queryKey: ["academic-periods-student"],
    queryFn: fetchAcademicPeriods,
    enabled: !!user,
  });

  const activePeriodCode = periods.find((p) => p.status === "active")?.code || "2026";
  const activeCourseSummary = overviews[selectedCourseIdx] || overviews[0] || null;

  const { data: results = [], isLoading: loadingExams } = useQuery({
    queryKey: ["student-history", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("exam_results")
        .select("*, tests(title, test_type, subjects(name))")
        .eq("student_id", user!.id)
        .order("finished_at", { ascending: false });
      return data || [];
    },
    enabled: !!user,
  });

  const { data: attendanceHistory } = useQuery({
    queryKey: ["student-history-attendance", user?.id],
    queryFn: async () => {
      const [{ data: att }, { data: just }, { data: alts }, { data: audits }] = await Promise.all([
        (supabase as any)
          .from("class_attendance")
          .select("*, class_sessions(title, starts_at), subjects(name)")
          .eq("student_id", user!.id)
          .order("updated_at", { ascending: false }),
        (supabase as any)
          .from("attendance_justifications")
          .select("*, class_sessions(title, starts_at), subjects(name)")
          .eq("student_id", user!.id)
          .order("created_at", { ascending: false }),
        (supabase as any)
          .from("alternative_activities")
          .select("*, class_sessions(title), subjects(name)")
          .eq("student_id", user!.id)
          .order("created_at", { ascending: false }),
        (supabase as any)
          .from("attendance_audit_logs")
          .select("*")
          .eq("student_id", user!.id)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      return {
        attendance: att || [],
        justifications: just || [],
        alternatives: alts || [],
        audits: audits || [],
      };
    },
    enabled: !!user,
  });

  const retakeMutation = useMutation({
    mutationFn: (params: { courseId: string; subjectId: string }) =>
      enrollStudentInRetakeSubject({
        studentId: user!.id,
        courseId: params.courseId,
        subjectId: params.subjectId,
        periodLabel: activePeriodCode,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["student-academic-overviews"] });
      queryClient.invalidateQueries({ queryKey: ["student-subjects"] });
      queryClient.invalidateQueries({ queryKey: ["student-subjects-page"] });
      toast.success(`Inscrição para repetição registada no período ${activePeriodCode}!`);
    },
    onError: (e: any) => toast.error(e?.message || "Não foi possível inscrever para repetição."),
  });

  const completedResults = results.filter((r: any) => r.status === "completed");
  const avgScore =
    activeCourseSummary?.generalAverage !== null && activeCourseSummary?.generalAverage !== undefined
      ? activeCourseSummary.generalAverage.toFixed(1)
      : completedResults.length > 0
      ? (
          completedResults.reduce((a: number, r: any) => a + (r.score || 0), 0) /
          completedResults.length
        ).toFixed(1)
      : "—";

  const passRate = completedResults.length > 0
    ? (
        (completedResults.filter((r: any) => (r.score || 0) / (r.max_score || 20) >= 0.5).length /
          completedResults.length) *
        100
      ).toFixed(0)
    : "—";

  return (
    <DashboardLayout role="student">
      <PageHeader
        title="Histórico & Painel Académico"
        subtitle="Cursos frequentados, progressões, disciplinas em atraso, notas e todas as tentativas"
        actions={
          overviews.length > 1 ? (
            <div className="flex flex-wrap gap-1.5">
              {overviews.map((ov, idx) => (
                <Button
                  key={ov.courseId}
                  size="sm"
                  variant={selectedCourseIdx === idx ? "default" : "outline"}
                  onClick={() => setSelectedCourseIdx(idx)}
                  className="text-xs"
                >
                  {ov.courseName}
                </Button>
              ))}
            </div>
          ) : undefined
        }
      />

      {/* KPIs Gerais */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Card className="border-border bg-card">
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-heading font-bold text-primary">{avgScore}</p>
            <p className="text-xs text-muted-foreground">Média Geral</p>
          </CardContent>
        </Card>
        <Card className="border-border bg-card">
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-heading font-bold text-foreground">
              {activeCourseSummary
                ? `${activeCourseSummary.courseCompletionPercentage}%`
                : completedResults.length}
            </p>
            <p className="text-xs text-muted-foreground">
              {activeCourseSummary ? "Conclusão do Curso" : "Avaliações Concluídas"}
            </p>
          </CardContent>
        </Card>
        <Card className="border-border bg-card">
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-heading font-bold text-emerald-600 dark:text-emerald-400">
              {activeCourseSummary ? activeCourseSummary.completedSubjectsCount : `${passRate}%`}
            </p>
            <p className="text-xs text-muted-foreground">
              {activeCourseSummary ? "Disciplinas Aprovadas" : "Taxa Aprovação"}
            </p>
          </CardContent>
        </Card>
        <Card className="border-border bg-card">
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-heading font-bold text-amber-600 dark:text-amber-400">
              {activeCourseSummary ? activeCourseSummary.carryoverSubjects.length : 0}
            </p>
            <p className="text-xs text-muted-foreground">Em Atraso</p>
          </CardContent>
        </Card>
      </div>

      {/* Painel Inteligente Curricular (quando matriculado num plano curricular) */}
      {!loadingOverviews && activeCourseSummary && (
        <Card className="mb-6 border-border bg-card">
          <CardHeader className="pb-3 border-b border-border/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="font-heading text-lg flex items-center gap-2">
                  <GraduationCap className="h-5 w-5 text-primary" />
                  {activeCourseSummary.courseName}
                </CardTitle>
                <CardDescription className="text-xs">
                  {activeCourseSummary.currentYear}.º Ano de {activeCourseSummary.totalYears} anos · Situação:{" "}
                  <strong className="uppercase text-foreground">
                    {activeCourseSummary.matriculationStatus}
                  </strong>
                </CardDescription>
              </div>
              <div className="w-full sm:w-56 space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-muted-foreground">Progresso do Curso</span>
                  <span className="font-bold text-primary">
                    {activeCourseSummary.completedCredits}/{activeCourseSummary.totalCurriculumCredits} cr.
                  </span>
                </div>
                <Progress value={activeCourseSummary.courseCompletionPercentage} className="h-2" />
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-5">
            <Tabs defaultValue="year" className="space-y-4">
              <TabsList className="flex flex-wrap h-auto gap-1 bg-muted/60 p-1">
                <TabsTrigger value="year" className="text-xs gap-1.5">
                  <BookOpen className="h-3.5 w-3.5" /> Ano Atual ({activeCourseSummary.currentYearSubjects.length})
                </TabsTrigger>
                <TabsTrigger value="carryovers" className="text-xs gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" /> Em Atraso ({activeCourseSummary.carryoverSubjects.length})
                </TabsTrigger>
                <TabsTrigger value="history" className="text-xs gap-1.5">
                  <History className="h-3.5 w-3.5" /> Registo Completo ({activeCourseSummary.fullAttemptHistory.length})
                </TabsTrigger>
                <TabsTrigger value="progressions" className="text-xs gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5" /> Progressões ({activeCourseSummary.progressions.length})
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Disciplinas do Ano Atual + Pendentes */}
              <TabsContent value="year" className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeCourseSummary.currentYearSubjects.map((s) => {
                    const badgeInfo = STATUS_BADGE_MAP[s.status] || STATUS_BADGE_MAP.em_curso;
                    return (
                      <div
                        key={s.subjectId}
                        className="p-3.5 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-semibold text-foreground">{s.subjectName}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {s.curricularYear}.º Ano · {s.credits} cr. · Tentativa #{s.attemptNumber}
                            {s.enrollmentType !== "regular" ? ` (${s.enrollmentType})` : ""}
                          </p>
                        </div>
                        <div className="text-right space-y-1">
                          <Badge variant="outline" className={`text-[10px] ${badgeInfo.className}`}>
                            {badgeInfo.label}
                          </Badge>
                          {s.finalGrade !== null && (
                            <p className="text-xs font-bold text-foreground">{s.finalGrade} val.</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </TabsContent>

              {/* Tab 2: Disciplinas em Atraso & Repetição */}
              <TabsContent value="carryovers" className="space-y-3">
                {activeCourseSummary.carryoverSubjects.length === 0 ? (
                  <div className="p-6 text-center rounded-xl border border-border bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs">
                    <CheckCircle2 className="h-7 w-7 mx-auto mb-1" />
                    Nenhuma disciplina em atraso. Excelente percurso académico!
                  </div>
                ) : (
                  activeCourseSummary.carryoverSubjects.map((c) => (
                    <div
                      key={c.subjectId}
                      className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-foreground">{c.subjectName}</span>
                          <Badge variant="outline" className="text-[10px]">
                            Origem: {c.originYear}.º Ano
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            Tentativas: {c.attempts}/{c.maxAttempts}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Última nota: {c.latestGrade !== null ? `${c.latestGrade} val.` : "Sem nota"}
                          {c.blockedReason && !c.alreadyActiveInPeriod ? ` · ${c.blockedReason}` : ""}
                        </p>
                      </div>

                      {c.alreadyActiveInPeriod ? (
                        <Badge className="bg-primary/15 text-primary border-primary/30 text-xs shrink-0" variant="outline">
                          <Clock className="h-3 w-3 mr-1" /> Já inscrito em {activePeriodCode}
                        </Badge>
                      ) : (
                        <Button
                          size="sm"
                          disabled={!c.canEnrollRetake || retakeMutation.isPending}
                          onClick={() =>
                            retakeMutation.mutate({
                              courseId: activeCourseSummary.courseId,
                              subjectId: c.subjectId,
                            })
                          }
                          className="gap-1.5 text-xs shrink-0"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Inscrever para Repetição ({activePeriodCode})
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </TabsContent>

              {/* Tab 3: Histórico Completo Imutável de Tentativas */}
              <TabsContent value="history">
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-muted/50 text-muted-foreground">
                        <th className="text-left p-3 font-medium">Disciplina</th>
                        <th className="text-center p-3 font-medium">Ano / Período</th>
                        <th className="text-center p-3 font-medium">Tentativa</th>
                        <th className="text-center p-3 font-medium">Tipo</th>
                        <th className="text-center p-3 font-medium">Nota Final</th>
                        <th className="text-center p-3 font-medium">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeCourseSummary.fullAttemptHistory.map((rec) => {
                        const badgeInfo = STATUS_BADGE_MAP[rec.status] || STATUS_BADGE_MAP.em_curso;
                        return (
                          <tr key={rec.id} className="border-b last:border-0 hover:bg-muted/20">
                            <td className="p-3 font-medium text-foreground">{rec.subject_name}</td>
                            <td className="p-3 text-center text-muted-foreground">
                              {rec.curricular_year}.º Ano ({rec.period_label})
                            </td>
                            <td className="p-3 text-center font-semibold">#{rec.attempt_number}</td>
                            <td className="p-3 text-center capitalize text-muted-foreground">
                              {rec.enrollment_type.replace("_", " ")}
                            </td>
                            <td className="p-3 text-center font-bold text-foreground">
                              {rec.final_grade !== null ? `${rec.final_grade}/20` : "—"}
                            </td>
                            <td className="p-3 text-center">
                              <Badge variant="outline" className={`text-[10px] ${badgeInfo.className}`}>
                                {badgeInfo.label}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </TabsContent>

              {/* Tab 4: Progressões Académicas */}
              <TabsContent value="progressions" className="space-y-3">
                {activeCourseSummary.progressions.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">
                    Ainda não existem registos de transição de ano para esta matrícula.
                  </p>
                ) : (
                  activeCourseSummary.progressions.map((pr) => (
                    <div
                      key={pr.id}
                      className="p-4 rounded-xl border border-border bg-muted/20 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2 font-bold text-foreground">
                          <Award className="h-4 w-4 text-primary" />
                          Transição: {pr.from_year}.º Ano → {pr.to_year}.º Ano
                        </div>
                        <Badge variant="outline">
                          {pr.decision.replace(/_/g, " ").toUpperCase()} · Média {pr.average_grade}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        Aprovadas: {pr.approved_subjects_count} · Reprovadas: {pr.failed_subjects_count} · Processado em{" "}
                        {new Date(pr.processed_at).toLocaleDateString("pt-PT")}
                      </p>
                      {Array.isArray(pr.reasons) && pr.reasons.length > 0 && (
                        <ul className="list-disc pl-4 text-muted-foreground space-y-0.5">
                          {pr.reasons.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      )}

      {/* Tabela Clássica de Avaliações / Exames Realizados */}
      <Card className="border-border bg-card">
        <CardHeader className="pb-2">
          <CardTitle className="font-heading text-base">Histórico de Testes & Exames Realizados</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left p-4 text-xs font-medium text-muted-foreground">Avaliação</th>
                <th className="text-left p-4 text-xs font-medium text-muted-foreground">Disciplina</th>
                <th className="text-left p-4 text-xs font-medium text-muted-foreground">Tipo</th>
                <th className="text-center p-4 text-xs font-medium text-muted-foreground">Nota</th>
                <th className="text-center p-4 text-xs font-medium text-muted-foreground">Estado</th>
                <th className="text-left p-4 text-xs font-medium text-muted-foreground">Data</th>
              </tr>
            </thead>
            <tbody>
              {loadingExams && (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-sm text-muted-foreground">
                    A carregar...
                  </td>
                </tr>
              )}
              {!loadingExams && results.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-sm text-muted-foreground">
                    Sem testes ou exames registados.
                  </td>
                </tr>
              )}
              {results.map((r: any) => {
                const passed = r.status === "completed" && (r.score || 0) / (r.max_score || 20) >= 0.5;
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                    <td className="p-3 text-sm font-medium">{r.tests?.title}</td>
                    <td className="p-3 text-xs text-muted-foreground">{r.tests?.subjects?.name}</td>
                    <td className="p-3">
                      <Badge variant="outline" className="text-[10px]">
                        {r.tests?.test_type === "exam" ? "Exame" : "Teste"}
                      </Badge>
                    </td>
                    <td className="p-3 text-center text-sm font-bold">
                      {r.status === "completed" ? `${r.score || 0}/${r.max_score || 20}` : "—"}
                    </td>
                    <td className="p-3 text-center">
                      <Badge
                        variant={
                          r.status === "terminated"
                            ? "destructive"
                            : passed
                            ? "default"
                            : r.status === "completed"
                            ? "destructive"
                            : "secondary"
                        }
                        className="text-[10px]"
                      >
                        {r.status === "terminated"
                          ? "Encerrado"
                          : r.status === "completed"
                          ? passed
                            ? "Aprovado"
                            : "Reprovado"
                          : "Em progresso"}
                      </Badge>
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {r.finished_at ? new Date(r.finished_at).toLocaleDateString("pt") : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Histórico de Assiduidade, Justificações, Actividades Alternativas & Alterações */}
      <Card className="mt-6">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" />
            Histórico de Assiduidade, Justificações e Compensações
          </CardTitle>
          <CardDescription className="text-xs">
            Aulas frequentadas, participações parciais, ausências, justificações, actividades alternativas e alterações registadas
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="att" className="space-y-4">
            <TabsList className="flex flex-wrap h-auto">
              <TabsTrigger value="att">Presenças ({attendanceHistory?.attendance?.length || 0})</TabsTrigger>
              <TabsTrigger value="just">Justificações ({attendanceHistory?.justifications?.length || 0})</TabsTrigger>
              <TabsTrigger value="alt">Act. Alternativas ({attendanceHistory?.alternatives?.length || 0})</TabsTrigger>
              <TabsTrigger value="audit">Alterações Manuais ({attendanceHistory?.audits?.length || 0})</TabsTrigger>
            </TabsList>

            <TabsContent value="att" className="space-y-2">
              {!attendanceHistory?.attendance?.length ? (
                <p className="text-xs text-muted-foreground">Sem registos de presença nas aulas síncronas.</p>
              ) : (
                attendanceHistory.attendance.map((r: any) => {
                  const meta = ATTENDANCE_STATUS_META[r.status as keyof typeof ATTENDANCE_STATUS_META] || ATTENDANCE_STATUS_META.absent;
                  return (
                    <div key={r.id} className="p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-semibold">{r.class_sessions?.title || "Aula"}</p>
                        <p className="text-muted-foreground">
                          {r.subjects?.name || ""}
                          {r.class_sessions?.starts_at ? ` · ${formatMaputoDate(r.class_sessions.starts_at)}` : ""}
                          {r.duration_minutes ? ` · ${r.duration_minutes} min` : ""}
                        </p>
                      </div>
                      <Badge variant="outline" className={`text-[10px] ${meta.badgeClass}`}>
                        {r.verification_source === "pending_join_click" ? "Acesso registado (pendente)" : meta.label}
                      </Badge>
                    </div>
                  );
                })
              )}
            </TabsContent>

            <TabsContent value="just" className="space-y-2">
              {!attendanceHistory?.justifications?.length ? (
                <p className="text-xs text-muted-foreground">Nenhuma justificação registada.</p>
              ) : (
                attendanceHistory.justifications.map((j: any) => (
                  <div key={j.id} className="p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold">{j.class_sessions?.title || "Aula"} ({j.subjects?.name || ""})</p>
                      <p className="text-muted-foreground">
                        {JUSTIFICATION_REASON_LABELS[j.reason_category as keyof typeof JUSTIFICATION_REASON_LABELS]} ·{" "}
                        {j.connectivity_description}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px]">
                      {j.status === "approved" ? "Aprovada" : j.status === "rejected" ? "Rejeitada" : "Pendente"}
                    </Badge>
                  </div>
                ))
              )}
            </TabsContent>

            <TabsContent value="alt" className="space-y-2">
              {!attendanceHistory?.alternatives?.length ? (
                <p className="text-xs text-muted-foreground">Nenhuma actividade alternativa atribuída.</p>
              ) : (
                attendanceHistory.alternatives.map((a: any) => (
                  <div key={a.id} className="p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold">{a.title}</p>
                      <p className="text-muted-foreground">
                        {a.subjects?.name || ""} · {a.class_sessions?.title || ""}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px]">
                      {a.status === "approved" ? "Concluída e Aprovada" : a.status === "submitted" ? "Submetida" : a.status}
                    </Badge>
                  </div>
                ))
              )}
            </TabsContent>

            <TabsContent value="audit" className="space-y-2">
              {!attendanceHistory?.audits?.length ? (
                <p className="text-xs text-muted-foreground">Sem alterações manuais registadas.</p>
              ) : (
                attendanceHistory.audits.map((au: any) => (
                  <div key={au.id} className="p-3 rounded-lg border flex items-center justify-between gap-2 text-xs">
                    <span>
                      Registo em <strong>{au.entity_type}</strong> ({au.action})
                    </span>
                    <span className="text-muted-foreground">{new Date(au.created_at).toLocaleString("pt-PT")}</span>
                  </div>
                ))
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </DashboardLayout>
  );
}
