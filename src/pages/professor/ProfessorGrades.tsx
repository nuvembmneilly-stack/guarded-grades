import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { getEffectiveAcademicRules } from "@/lib/curriculumEngine";
import { fetchAcademicRules, syncStudentGradesToCurriculum } from "@/lib/curriculumService";
import {
  calculateAttendanceMetrics,
  calculateIntegratedFinalGrade,
  resolveEffectiveAttendancePolicy,
  round2,
} from "@/lib/attendanceGrading";
import { fetchAttendancePolicies } from "@/lib/attendanceService";
import { Save, Calculator, Download } from "lucide-react";

export default function ProfessorGrades() {
  const { user, roles } = useAuth();
  const isAdmin = roles.includes("admin");
  const { toast } = useToast();
  const qc = useQueryClient();
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [editingGrades, setEditingGrades] = useState<Record<string, any>>({});

  const { data: subjects = [] } = useQuery({
    queryKey: ["prof-subjects-grades", user?.id, isAdmin],
    queryFn: async () => {
      let query = (supabase as any).from("subjects").select("id, name, course_id");
      if (!isAdmin) {
        query = query.eq("professor_id", user!.id);
      }
      const { data } = await query.order("name");
      return data || [];
    },
    enabled: !!user,
  });

  const { data: allRules = [] } = useQuery({
    queryKey: ["prof-academic-rules"],
    queryFn: fetchAcademicRules,
    enabled: !!user,
  });

  const { data: attendancePolicies = [] } = useQuery({
    queryKey: ["prof-attendance-policies"],
    queryFn: fetchAttendancePolicies,
    enabled: !!user,
  });

  const selectedCourseId = (subjects as any[]).find((s) => s.id === selectedSubject)?.course_id || null;
  const effectiveRules = getEffectiveAcademicRules(allRules, selectedCourseId);
  const effectiveAttendancePolicy = resolveEffectiveAttendancePolicy(attendancePolicies, {
    subjectId: selectedSubject || null,
    courseId: selectedCourseId,
  });
  const minPassingGrade = effectiveRules.min_passing_grade;

  const { data: students = [], isLoading } = useQuery({
    queryKey: ["prof-grades-students", selectedSubject],
    queryFn: async () => {
      if (!selectedSubject) return [];

      // Buscar estudantes inscritos
      const { data: enrollments } = await (supabase as any)
        .from("enrollments")
        .select("student_id")
        .eq("subject_id", selectedSubject);
      if (!enrollments?.length) return [];

      // Buscar perfis
      const studentIds = enrollments.map((e: any) => e.student_id);
      const { data: profilesData } = await (supabase as any)
        .from("profiles")
        .select("id, full_name")
        .in("id", studentIds);
      const profileMap: Record<string, string> = {};
      (profilesData || []).forEach((p: any) => { profileMap[p.id] = p.full_name; });

      // Buscar testes da disciplina
      const { data: tests } = await (supabase as any)
        .from("tests")
        .select("id, title, assessment_number, assessment_type, test_type")
        .eq("subject_id", selectedSubject);

      // Buscar resultados automáticos
      const testIds = (tests || []).map((t: any) => t.id);
      const { data: results } = testIds.length
        ? await (supabase as any).from("exam_results").select("*").in("test_id", testIds).eq("status", "completed")
        : { data: [] };

      // Buscar notas manuais, sessões síncronas e presenças
      const [{ data: grades }, { data: sessionsData }, { data: attendanceData }] = await Promise.all([
        (supabase as any)
          .from("grades")
          .select("*")
          .eq("subject_id", selectedSubject)
          .in("student_id", studentIds),
        (supabase as any)
          .from("class_sessions")
          .select("id, subject_id, status, starts_at, ends_at, duration_minutes")
          .eq("subject_id", selectedSubject),
        (supabase as any)
          .from("class_attendance")
          .select("*")
          .eq("subject_id", selectedSubject)
          .in("student_id", studentIds),
      ]);

      return studentIds.map((studentId: string) => {
        const studentName = profileMap[studentId] || "Estudante";
        const grade = (grades || []).find((g: any) => g.student_id === studentId) || {};

        const getAutoScore = (assessmentNumber: number) => {
          const test = (tests || []).find((t: any) =>
            t.assessment_number === assessmentNumber && t.test_type !== "exam"
          );
          if (!test) return 0;
          const result = (results || []).find((r: any) =>
            r.test_id === test.id && r.student_id === studentId
          );
          if (!result) return 0;
          return result.max_score > 0 ? parseFloat(((result.score / result.max_score) * 20).toFixed(2)) : 0;
        };

        const getExamAutoScore = (examType: string) => {
          const test = (tests || []).find((t: any) =>
            t.test_type === "exam" && t.assessment_type === examType
          );
          if (!test) return 0;
          const result = (results || []).find((r: any) =>
            r.test_id === test.id && r.student_id === studentId
          );
          if (!result) return 0;
          return result.max_score > 0 ? parseFloat(((result.score / result.max_score) * 20).toFixed(2)) : 0;
        };

        const t1 = grade.test1_score ?? getAutoScore(1);
        const t2 = grade.test2_score ?? getAutoScore(2);
        const t3 = grade.fieldwork_score ?? 0;
        const frequency = parseFloat(((t1 + t2 + t3) / 3).toFixed(2));
        const examScore = grade.exam_score ?? getExamAutoScore("exam");
        const retakeScore = grade.retake_score ?? getExamAutoScore("retake");
        const effectiveExam = retakeScore > 0 ? retakeScore : examScore;
        const evaluationsScore = round2(frequency * 0.4 + effectiveExam * 0.6);

        const stAttendance = (attendanceData || []).filter((a: any) => a.student_id === studentId);
        const attMetrics = calculateAttendanceMetrics(
          sessionsData || [],
          stAttendance,
          effectiveAttendancePolicy
        );
        const hasApplicableSessions =
          attMetrics.applicableSessionsCount > 0 && attMetrics.possiblePoints > 0;
        const integrated = calculateIntegratedFinalGrade({
          evaluationsScore,
          attendanceScore: attMetrics.attendanceScore,
          hasApplicableSessions,
          policy: effectiveAttendancePolicy,
        });

        return {
          studentId,
          studentName,
          t1, t2, t3,
          frequency,
          examScore,
          retakeScore,
          evaluationsScore,
          attendanceScore: attMetrics.attendanceScore,
          attendanceRate: attMetrics.attendanceRatePercent,
          hasApplicableSessions,
          effectiveAttWeight: integrated.effectiveAttendanceWeight,
          effectiveEvalWeight: integrated.effectiveEvaluationsWeight,
          finalScore: integrated.finalScore,
          explanation: integrated.explanation,
          passed: integrated.finalScore >= minPassingGrade,
          gradeId: grade.id,
        };
      });
    },
    enabled: !!selectedSubject,
  });

  const saveGrades = useMutation({
    mutationFn: async (studentId: string) => {
      const editing = editingGrades[studentId] || {};
      const student = (students as any[]).find((s: any) => s.studentId === studentId);
      if (!student) return;

      const t1 = parseFloat(editing.t1 ?? student.t1) || 0;
      const t2 = parseFloat(editing.t2 ?? student.t2) || 0;
      const t3 = parseFloat(editing.t3 ?? student.t3) || 0;
      const frequency = parseFloat(((t1 + t2 + t3) / 3).toFixed(2));
      const examScore = parseFloat(editing.examScore ?? student.examScore) || 0;
      const retakeScore = parseFloat(editing.retakeScore ?? student.retakeScore) || 0;
      const effectiveExam = retakeScore > 0 ? retakeScore : examScore;
      const evaluationsScore = round2(frequency * 0.4 + effectiveExam * 0.6);

      const integrated = calculateIntegratedFinalGrade({
        evaluationsScore,
        attendanceScore: student.attendanceScore,
        hasApplicableSessions: student.hasApplicableSessions,
        policy: effectiveAttendancePolicy,
      });

      const finalScore = integrated.finalScore;

      await (supabase as any).from("grades").upsert({
        student_id: studentId,
        subject_id: selectedSubject,
        test1_score: t1,
        test2_score: t2,
        fieldwork_score: t3,
        frequency_score: frequency,
        exam_score: examScore,
        retake_score: retakeScore,
        attendance_score: integrated.attendanceScore,
        attendance_rate: student.attendanceRate ?? 0,
        evaluations_score: integrated.evaluationsScore,
        attendance_weight: integrated.effectiveAttendanceWeight,
        evaluations_weight: integrated.effectiveEvaluationsWeight,
        calculation_breakdown: {
          explanation: integrated.explanation,
          attendanceContribution: integrated.attendanceContribution,
          evaluationsContribution: integrated.evaluationsContribution,
          hasApplicableSessions: integrated.hasApplicableSessions,
        },
        final_score: finalScore,
        status: finalScore >= minPassingGrade ? "approved" : "failed",
        updated_at: new Date().toISOString(),
      }, { onConflict: "student_id,subject_id" });

      await (supabase as any)
        .from("notifications")
        .insert({
          user_id: studentId,
          title: "Classificação atualizada",
          message: `A tua nota foi atualizada (${integrated.explanation}).`,
          type: "grade",
          link: "/student/results",
        })
        .then(undefined, () => undefined);

      if (selectedCourseId) {
        await syncStudentGradesToCurriculum(studentId, selectedCourseId).catch(() => undefined);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prof-grades-students"] });
      toast({ title: "Notas guardadas com sucesso!" });
    },
    onError: (e: any) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const updateEditing = (studentId: string, field: string, value: string) => {
    setEditingGrades(prev => ({
      ...prev,
      [studentId]: { ...prev[studentId], [field]: value }
    }));
  };

  const handleExportGradesCsv = () => {
    const subName = (subjects as any[]).find((s) => s.id === selectedSubject)?.name || "disciplina";
    const header = [
      "Estudante",
      "T1",
      "T2",
      "T3",
      "Frequencia",
      "Exame",
      "Recorrencia",
      "Avaliacoes_70pct",
      "Assiduidade_30pct",
      "Taxa_Presenca_pct",
      "Nota_Final",
      "Estado",
    ];
    const rows = (students as any[]).map((s: any) =>
      [
        `"${(s.studentName || "").replace(/"/g, '""')}"`,
        s.t1,
        s.t2,
        s.t3,
        s.frequency,
        s.examScore,
        s.retakeScore,
        s.evaluationsScore,
        s.attendanceScore ?? "Sem sessoes",
        s.attendanceRate ?? 0,
        s.finalScore,
        s.passed ? "Aprovado" : "Reprovado",
      ].join(",")
    );
    const blob = new Blob(["\uFEFF" + [header.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pauta-${subName.replace(/\s+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardLayout role="professor">
      <PageHeader title="Notas dos Estudantes" subtitle="Gestão completa de avaliações + assiduidade (30% / 70%)" actions={
        <div className="flex flex-wrap items-center gap-2">
          {selectedSubject && (students as any[]).length > 0 && (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={handleExportGradesCsv}>
              <Download className="h-4 w-4" /> Exportar CSV / Excel
            </Button>
          )}
          <Select value={selectedSubject} onValueChange={setSelectedSubject}>
            <SelectTrigger className="w-[220px]"><SelectValue placeholder="Selecionar disciplina" /></SelectTrigger>
            <SelectContent>
              {(subjects as any[]).map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      } />

      {!selectedSubject ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">Selecciona uma disciplina para ver as notas.</CardContent></Card>
      ) : isLoading ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">A carregar...</CardContent></Card>
      ) : (students as any[]).length === 0 ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum estudante inscrito nesta disciplina.</CardContent></Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-4 text-xs text-muted-foreground bg-muted/50 p-3 rounded-lg">
            <Calculator className="h-4 w-4 flex-shrink-0" />
            <span><strong>Avaliações ({Math.round(effectiveAttendancePolicy.evaluations_weight * 100)}%)</strong> = Freq. 40% + Exame 60%</span>
            <span>•</span>
            <span><strong>Assiduidade ({Math.round(effectiveAttendancePolicy.attendance_weight * 100)}%)</strong> = (Pts Obtidos ÷ Possíveis) × 20</span>
            <span>•</span>
            <span><strong>Aprovação</strong> ≥ {minPassingGrade} valores</span>
          </div>

          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground">Estudante</th>
                      <th className="text-center p-3 text-xs font-medium text-muted-foreground">T1 /20</th>
                      <th className="text-center p-3 text-xs font-medium text-muted-foreground">T2 /20</th>
                      <th className="text-center p-3 text-xs font-medium text-muted-foreground">T3 /20</th>
                      <th className="text-center p-3 text-xs font-medium text-primary bg-primary/10">Freq.</th>
                      <th className="text-center p-3 text-xs font-medium text-muted-foreground">Exame /20</th>
                      <th className="text-center p-3 text-xs font-medium text-muted-foreground">Recorr. /20</th>
                      <th className="text-center p-3 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-500/10">
                        Assid. ({Math.round(effectiveAttendancePolicy.attendance_weight * 100)}%)
                      </th>
                      <th className="text-center p-3 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-500/10">Final /20</th>
                      <th className="text-center p-3 text-xs font-medium text-muted-foreground">Estado</th>
                      <th className="text-center p-3 text-xs font-medium text-muted-foreground">Guardar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(students as any[]).map((s: any) => {
                      const editing = editingGrades[s.studentId] || {};
                      const t1 = parseFloat(editing.t1 ?? s.t1) || 0;
                      const t2 = parseFloat(editing.t2 ?? s.t2) || 0;
                      const t3 = parseFloat(editing.t3 ?? s.t3) || 0;
                      const examScore = parseFloat(editing.examScore ?? s.examScore) || 0;
                      const retakeScore = parseFloat(editing.retakeScore ?? s.retakeScore) || 0;
                      const freq = parseFloat(((t1 + t2 + t3) / 3).toFixed(2));
                      const effectiveExam = retakeScore > 0 ? retakeScore : examScore;
                      const evaluationsScore = round2(freq * 0.4 + effectiveExam * 0.6);
                      const integrated = calculateIntegratedFinalGrade({
                        evaluationsScore,
                        attendanceScore: s.attendanceScore,
                        hasApplicableSessions: s.hasApplicableSessions,
                        policy: effectiveAttendancePolicy,
                      });
                      const final = integrated.finalScore;
                      const passed = final >= minPassingGrade;
                      const initials = s.studentName.split(" ").map((n: string) => n[0]).join("").slice(0, 2);

                      return (
                        <tr key={s.studentId} className="border-b last:border-0 hover:bg-muted/20">
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              <Avatar className="h-7 w-7"><AvatarFallback className="text-[9px] bg-secondary text-secondary-foreground">{initials}</AvatarFallback></Avatar>
                              <span className="text-sm font-medium">{s.studentName}</span>
                            </div>
                          </td>
                          {[
                            { field: "t1", value: t1 },
                            { field: "t2", value: t2 },
                            { field: "t3", value: t3 },
                          ].map(({ field, value }) => (
                            <td key={field} className="p-2 text-center">
                              <Input type="number" min="0" max="20" step="0.5"
                                value={editing[field] ?? value}
                                onChange={e => updateEditing(s.studentId, field, e.target.value)}
                                className="w-16 text-center text-xs h-8" />
                            </td>
                          ))}
                          <td className="p-3 text-center bg-primary/10">
                            <span className="text-sm font-bold text-primary">{freq}</span>
                          </td>
                          {[
                            { field: "examScore", value: examScore },
                            { field: "retakeScore", value: retakeScore },
                          ].map(({ field, value }) => (
                            <td key={field} className="p-2 text-center">
                              <Input type="number" min="0" max="20" step="0.5"
                                value={editing[field] ?? value}
                                onChange={e => updateEditing(s.studentId, field, e.target.value)}
                                className="w-16 text-center text-xs h-8" />
                            </td>
                          ))}
                          <td className="p-3 text-center bg-blue-500/10">
                            <div className="text-xs font-bold text-blue-700 dark:text-blue-300">
                              {s.attendanceScore !== null ? `${s.attendanceScore}/20` : "—"}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              {s.hasApplicableSessions ? `${s.attendanceRate}%` : "Sem aulas"}
                            </div>
                          </td>
                          <td className="p-3 text-center bg-emerald-500/10" title={integrated.explanation}>
                            <span className={`text-sm font-bold ${passed ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}`}>{final}</span>
                          </td>
                          <td className="p-3 text-center">
                            {passed ? (
                              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-0 text-[10px]">Aprovado</Badge>
                            ) : (
                              <Badge variant="destructive" className="text-[10px]">Reprovado</Badge>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            <Button size="sm" variant="outline" className="h-7 w-7 p-0" onClick={() => saveGrades.mutate(s.studentId)}>
                              <Save className="h-3 w-3" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </DashboardLayout>
  );
}