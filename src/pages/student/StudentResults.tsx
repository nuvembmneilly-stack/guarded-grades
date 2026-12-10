import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, XCircle, Clock, Loader2, History } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import {
  calculateAttendanceMetrics,
  calculateIntegratedFinalGrade,
  resolveEffectiveAttendancePolicy,
  round2,
} from "@/lib/attendanceGrading";
import { fetchAttendancePolicies } from "@/lib/attendanceService";
import { fetchAcademicRules } from "@/lib/curriculumService";
import { getEffectiveAcademicRules } from "@/lib/curriculumEngine";

export default function StudentResults() {
  const { user } = useAuth();

  // Buscar perfil do estudante
  const { data: profile } = useQuery({
    queryKey: ["student-profile", user?.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("profiles")
        .select("full_name, email, avatar_url")
        .eq("id", user!.id)
        .single();
      return data;
    },
    enabled: !!user,
  });

  // Buscar resultados completos
  const { data: results = [], isLoading } = useQuery({
    queryKey: ["student-results-full", user?.id],
    queryFn: async () => {
      if (!user) return [];

      // Buscar disciplinas inscritas
      const { data: enrollments } = await (supabase as any)
        .from("enrollments")
        .select("subject_id")
        .eq("student_id", user.id);

      if (!enrollments?.length) return [];

      const subjectIds = enrollments
        .map((e: any) => e.subject_id)
        .filter(Boolean);

      if (!subjectIds.length) return [];

      // Buscar disciplinas
      const { data: subjects } = await (supabase as any)
        .from("subjects")
        .select("id, name, description, course_id")
        .in("id", subjectIds);

      if (!subjects?.length) return [];

      // Buscar políticas de assiduidade, regras académicas, sessões síncronas, presenças e auditoria
      const [
        policies,
        allRules,
        { data: sessionsData },
        { data: attendanceData },
        { data: auditData },
      ] = await Promise.all([
        fetchAttendancePolicies(),
        fetchAcademicRules(),
        (supabase as any)
          .from("class_sessions")
          .select("id, subject_id, status, starts_at, ends_at, duration_minutes")
          .in("subject_id", subjectIds),
        (supabase as any)
          .from("class_attendance")
          .select("*")
          .eq("student_id", user.id)
          .in("subject_id", subjectIds),
        (supabase as any)
          .from("attendance_audit_logs")
          .select("id, entity_type, subject_id, action, created_at, new_data")
          .eq("student_id", user.id)
          .order("created_at", { ascending: false })
          .limit(30),
      ]);

      // Buscar testes de cada disciplina
      const { data: tests } = await (supabase as any)
        .from("tests")
        .select("id, title, assessment_number, assessment_type, test_type, subject_id, duration_minutes")
        .in("subject_id", subjectIds);

      // Buscar resultados dos testes do estudante
      const testIds = (tests || []).map((t: any) => t.id);
      const { data: examResults } = testIds.length
        ? await (supabase as any)
            .from("exam_results")
            .select("*")
            .in("test_id", testIds)
            .eq("student_id", user.id)
            .eq("status", "completed")
        : { data: [] };

      // Buscar notas finais calculadas
      const { data: grades } = await (supabase as any)
        .from("grades")
        .select("*")
        .in("subject_id", subjectIds)
        .eq("student_id", user.id);

      // Montar resultados por disciplina
      return subjects.map((subject: any) => {
        const subjectTests = (tests || []).filter(
          (t: any) => t.subject_id === subject.id
        );
        const grade =
          (grades || []).find((g: any) => g.subject_id === subject.id) || {};

        const getScore = (assessmentNumber: number) => {
          const test = subjectTests.find(
            (t: any) =>
              t.assessment_number === assessmentNumber &&
              t.test_type !== "exam"
          );
          if (!test) return null;
          const result = (examResults || []).find(
            (r: any) => r.test_id === test.id
          );
          if (!result) return null;
          return result.max_score > 0
            ? parseFloat(((result.score / result.max_score) * 20).toFixed(2))
            : 0;
        };

        const getExamScore = (type: string) => {
          const test = subjectTests.find(
            (t: any) =>
              t.test_type === "exam" && t.assessment_type === type
          );
          if (!test) return null;
          const result = (examResults || []).find(
            (r: any) => r.test_id === test.id
          );
          if (!result) return null;
          return result.max_score > 0
            ? parseFloat(((result.score / result.max_score) * 20).toFixed(2))
            : 0;
        };

        const t1 = grade.test1_score ?? getScore(1);
        const t2 = grade.test2_score ?? getScore(2);
        const t3 = grade.fieldwork_score ?? null;
        const examScore = grade.exam_score ?? getExamScore("exam");
        const retakeScore = grade.retake_score ?? getExamScore("retake");

        const frequency =
          t1 !== null && t2 !== null
            ? parseFloat(
                (((t1 ?? 0) + (t2 ?? 0) + (t3 ?? 0)) / 3).toFixed(2)
              )
            : null;

        const effectiveExam =
          retakeScore !== null && retakeScore > 0 ? retakeScore : examScore;

        const evaluationsScore =
          frequency !== null && effectiveExam !== null
            ? round2(frequency * 0.4 + effectiveExam * 0.6)
            : grade.evaluations_score ?? grade.final_score ?? null;

        const policy = resolveEffectiveAttendancePolicy(policies, {
          subjectId: subject.id,
          courseId: subject.course_id,
        });
        const effRules = getEffectiveAcademicRules(allRules, subject.course_id);
        const minPassing = effRules.min_passing_grade;

        const subjectSessions = (sessionsData || []).filter((s: any) => s.subject_id === subject.id);
        const subjectAttendance = (attendanceData || []).filter((a: any) => a.subject_id === subject.id);
        const attMetrics = calculateAttendanceMetrics(subjectSessions, subjectAttendance, policy);
        const hasApplicableSessions = attMetrics.applicableSessionsCount > 0 && attMetrics.possiblePoints > 0;

        const integrated =
          evaluationsScore !== null
            ? calculateIntegratedFinalGrade({
                evaluationsScore,
                attendanceScore: attMetrics.attendanceScore,
                hasApplicableSessions,
                policy,
              })
            : null;

        const finalScore = integrated ? integrated.finalScore : grade.final_score ?? null;

        const status =
          finalScore !== null
            ? finalScore >= minPassing
              ? "Aprovado"
              : "Reprovado"
            : "Pendente";

        const attWeightPct = integrated
          ? Math.round(integrated.effectiveAttendanceWeight * 100)
          : hasApplicableSessions
          ? Math.round(policy.attendance_weight * 100)
          : 0;
        const evalWeightPct = integrated
          ? Math.round(integrated.effectiveEvaluationsWeight * 100)
          : hasApplicableSessions
          ? Math.round(policy.evaluations_weight * 100)
          : 100;

        const subjectAudit = (auditData || []).filter((au: any) => au.subject_id === subject.id).slice(0, 5);

        return {
          id: subject.id,
          name: subject.name,
          minPassing,
          attMetrics,
          evaluationsScore,
          integrated,
          attWeightPct,
          evalWeightPct,
          subjectAudit,
          assessments: [
            {
              label: "Assiduidade nas Aulas Síncronas",
              score: attMetrics.attendanceScore,
              weight: `${attWeightPct}%`,
              type: "attendance",
              highlight: true,
              badgeText: "Assiduidade",
            },
            {
              label: "Teste 1",
              score: t1,
              weight: "33% da Freq.",
              type: "test",
            },
            {
              label: "Teste 2",
              score: t2,
              weight: "33% da Freq.",
              type: "test",
            },
            {
              label: "Trabalho de Campo",
              score: t3,
              weight: "33% da Freq.",
              type: "fieldwork",
            },
            {
              label: "Frequência",
              score: frequency,
              weight: "40% das Aval.",
              type: "frequency",
              highlight: true,
              badgeText: "Frequência",
            },
            {
              label: "Exame",
              score: examScore,
              weight: "60% das Aval.",
              type: "exam",
            },
            {
              label: "Recorrência",
              score: retakeScore,
              weight: "60% das Aval.",
              type: "retake",
            },
            {
              label: "Componente Outras Avaliações",
              score: evaluationsScore,
              weight: `${evalWeightPct}%`,
              type: "evaluations",
              highlight: true,
              badgeText: "Avaliações",
            },
          ],
          finalScore,
          status,
        };
      });
    },
    enabled: !!user,
  });

  const totalAprovado = results.filter(
    (r: any) => r.status === "Aprovado"
  ).length;
  const totalReprovado = results.filter(
    (r: any) => r.status === "Reprovado"
  ).length;
  const totalPendente = results.filter(
    (r: any) => r.status === "Pendente"
  ).length;
  const mediaGeral =
    results.filter((r: any) => r.finalScore !== null).length > 0
      ? (
          results
            .filter((r: any) => r.finalScore !== null)
            .reduce((acc: number, r: any) => acc + r.finalScore, 0) /
          results.filter((r: any) => r.finalScore !== null).length
        ).toFixed(2)
      : "—";

  if (isLoading) {
    return (
      <DashboardLayout role="student">
        <PageHeader title="Avaliações & Resultados" />
        <Card>
          <CardContent className="p-8 text-center">
            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary" />
            <p className="text-muted-foreground">A carregar resultados...</p>
          </CardContent>
        </Card>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout role="student">
      <PageHeader
        title="Avaliações & Resultados"
        subtitle="Consultar notas e desempenho por disciplina"
      />

      {/* Perfil do estudante */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-muted/10 rounded-lg border mb-6">
        <div>
          <span className="text-xs text-muted-foreground">Nome Completo</span>
          <p className="font-medium">{profile?.full_name || "—"}</p>
        </div>
        <div>
          <span className="text-xs text-muted-foreground">Email</span>
          <p className="font-medium text-sm">{user?.email || "—"}</p>
        </div>
        <div>
          <span className="text-xs text-muted-foreground">Disciplinas</span>
          <p className="font-medium">{results.length}</p>
        </div>
        <div>
          <span className="text-xs text-muted-foreground">Média Geral</span>
          <p className="font-bold text-lg">{mediaGeral} valores</p>
        </div>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-green-600">{totalAprovado}</p>
            <p className="text-xs text-muted-foreground"> Aprovado</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-red-600">{totalReprovado}</p>
            <p className="text-xs text-muted-foreground"> Reprovado</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-yellow-600">{totalPendente}</p>
            <p className="text-xs text-muted-foreground"> Pendente</p>
          </CardContent>
        </Card>
      </div>

      {/* Resultados por disciplina */}
      {results.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground">
            Nenhum resultado disponível. Realiza os testes e exames para ver as tuas notas.
          </CardContent>
        </Card>
      ) : (
        (results as any[]).map((subject: any) => (
          <Card key={subject.id} className="mb-6">
            <CardContent className="p-0">
              {/* Cabeçalho da disciplina */}
              <div className="p-4 border-b bg-muted/10 flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h3 className="font-semibold text-lg">{subject.name}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {subject.integrated
                      ? subject.integrated.explanation
                      : `Composição: Assiduidade (${subject.attWeightPct}%) + Outras Avaliações (${subject.evalWeightPct}%)`}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-bold">
                    {subject.finalScore !== null ? subject.finalScore : "—"}
                  </div>
                  <Badge
                    className={`text-[10px] mt-1 ${
                      subject.status === "Aprovado"
                        ? "bg-green-100 text-green-700 border-0"
                        : subject.status === "Reprovado"
                        ? "bg-red-100 text-red-700 border-0"
                        : "bg-yellow-100 text-yellow-700 border-0"
                    }`}
                  >
                    {subject.status === "Aprovado" && (
                      <CheckCircle2 className="h-3 w-3 mr-1" />
                    )}
                    {subject.status === "Reprovado" && (
                      <XCircle className="h-3 w-3 mr-1" />
                    )}
                    {subject.status === "Pendente" && (
                      <Clock className="h-3 w-3 mr-1" />
                    )}
                    {subject.status}
                  </Badge>
                </div>
              </div>

              {/* Tabela de avaliações */}
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/30">
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground">
                        Avaliação
                      </th>
                      <th className="text-center p-3 text-xs font-medium text-muted-foreground">
                        Peso
                      </th>
                      <th className="text-center p-3 text-xs font-medium text-muted-foreground">
                        Nota /20
                      </th>
                      <th className="text-center p-3 text-xs font-medium text-muted-foreground">
                        Estado
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {subject.assessments.map((a: any, i: number) => {
                      // Esconder recorrência se for 0 ou nula
                      if (a.type === "retake" && !a.score) return null;
                      return (
                        <tr
                          key={i}
                          className={`border-b last:border-0 transition-colors ${
                            a.highlight
                              ? "bg-blue-50"
                              : a.type === "exam" || a.type === "retake"
                              ? "bg-green-50/50"
                              : "hover:bg-muted/20"
                          }`}
                        >
                          <td className="p-3 text-sm font-medium">
                            {a.label}
                            {a.type === "retake" && (
                              <Badge
                                variant="outline"
                                className="ml-2 text-[9px]"
                              >
                                Recorrência
                              </Badge>
                            )}
                            {a.highlight && (
                              <Badge className="ml-2 text-[9px] bg-blue-100 text-blue-700 border-0">
                                {a.badgeText || "Frequência"}
                              </Badge>
                            )}
                          </td>
                          <td className="p-3 text-center text-sm text-muted-foreground">
                            {a.weight}
                          </td>
                          <td className="p-3 text-center">
                            {a.score !== null ? (
                              <span
                                className={`font-bold text-sm ${
                                  a.highlight
                                    ? "text-blue-700"
                                    : a.score >= 10
                                    ? "text-green-700"
                                    : "text-red-600"
                                }`}
                              >
                                {a.score}
                              </span>
                            ) : (
                              <span className="text-muted-foreground text-sm">
                                —
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            {a.score !== null ? (
                              a.highlight ? (
                                <Badge className="bg-blue-100 text-blue-700 border-0 text-[10px]">
                                  Calculado
                                </Badge>
                              ) : a.score >= 10 ? (
                                <Badge className="bg-green-100 text-green-700 border-0 text-[10px]">
                                  Positivo
                                </Badge>
                              ) : (
                                <Badge className="bg-red-100 text-red-700 border-0 text-[10px]">
                                   Negativo
                                </Badge>
                              )
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-[10px] text-muted-foreground"
                              >
                                 Pendente
                              </Badge>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Fórmula de cálculo e composição 30/70 */}
              <div className="p-3.5 bg-muted/20 border-t space-y-2">
                <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-muted-foreground">
                  <span>
                    <strong>Assiduidade ({subject.attWeightPct}%):</strong>{" "}
                    {subject.attMetrics?.attendanceScore !== null
                      ? `${subject.attMetrics.attendanceScore}/20 (${subject.attMetrics.earnedPoints}/${subject.attMetrics.possiblePoints} pts)`
                      : "Sem aulas síncronas aplicáveis"}
                  </span>
                  <span>|</span>
                  <span>
                    <strong>Outras Avaliações ({subject.evalWeightPct}%):</strong>{" "}
                    {subject.evaluationsScore !== null ? `${subject.evaluationsScore}/20` : "Pendente"}
                  </span>
                  <span>|</span>
                  <span>
                    <strong>Aprovação ≥ {subject.minPassing} valores</strong>
                  </span>
                </div>
                {subject.subjectAudit?.length > 0 && (
                  <div className="pt-2 border-t text-[11px] text-muted-foreground">
                    <p className="font-medium flex items-center gap-1 mb-1">
                      <History className="h-3 w-3" /> Histórico recente de alterações:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {subject.subjectAudit.map((au: any) => (
                        <span key={au.id} className="rounded border bg-background px-2 py-0.5">
                          {au.entity_type === "grades" ? "Nota" : "Assiduidade"} ({au.action}) ·{" "}
                          {new Date(au.created_at).toLocaleDateString("pt-PT")}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        ))
      )}
    </DashboardLayout>
  );
}