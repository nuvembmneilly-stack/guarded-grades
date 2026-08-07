import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, XCircle, Clock, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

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
        .select("id, name, description")
        .in("id", subjectIds);

      if (!subjects?.length) return [];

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

        const finalScore =
          frequency !== null && effectiveExam !== null
            ? parseFloat(
                (frequency * 0.4 + effectiveExam * 0.6).toFixed(2)
              )
            : grade.final_score ?? null;

        const status =
          finalScore !== null
            ? finalScore >= 10
              ? "Aprovado"
              : "Reprovado"
            : "Pendente";

        return {
          id: subject.id,
          name: subject.name,
          assessments: [
            {
              label: "Teste 1",
              score: t1,
              weight: "33%",
              type: "test",
            },
            {
              label: "Teste 2",
              score: t2,
              weight: "33%",
              type: "test",
            },
            {
              label: "Trabalho de Campo",
              score: t3,
              weight: "33%",
              type: "fieldwork",
            },
            {
              label: "Frequência",
              score: frequency,
              weight: "40%",
              type: "frequency",
              highlight: true,
            },
            {
              label: "Exame",
              score: examScore,
              weight: "60%",
              type: "exam",
            },
            {
              label: "Recorrência",
              score: retakeScore,
              weight: "60%",
              type: "retake",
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
            <p className="text-xs text-muted-foreground">✅ Aprovado</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-red-600">{totalReprovado}</p>
            <p className="text-xs text-muted-foreground">❌ Reprovado</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-yellow-600">{totalPendente}</p>
            <p className="text-xs text-muted-foreground">⏳ Pendente</p>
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
              <div className="p-4 border-b bg-muted/10 flex justify-between items-center">
                <div>
                  <h3 className="font-semibold text-lg">{subject.name}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Frequência × 40% + Exame × 60%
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
                                Frequência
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
                                  ✅ Positivo
                                </Badge>
                              ) : (
                                <Badge className="bg-red-100 text-red-700 border-0 text-[10px]">
                                  ❌ Negativo
                                </Badge>
                              )
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-[10px] text-muted-foreground"
                              >
                                ⏳ Pendente
                              </Badge>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Fórmula de cálculo */}
              <div className="p-3 bg-muted/20 border-t">
                <p className="text-xs text-muted-foreground text-center">
                  <strong>Fórmula:</strong> Frequência = (T1 + T2 + T3) ÷ 3 &nbsp;|&nbsp;
                  Nota Final = Frequência × 40% + Exame × 60% &nbsp;|&nbsp;
                  <strong>Aprovação ≥ 10 valores</strong>
                </p>
              </div>
            </CardContent>
          </Card>
        ))
      )}
    </DashboardLayout>
  );
}