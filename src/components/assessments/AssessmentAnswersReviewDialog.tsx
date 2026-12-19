import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2, XCircle, Save, User, AlignLeft, Loader2, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { authorizeStudentRetake } from "@/lib/assessmentRetakeService";
import {
  calculateGradedTotalScore,
  getOptionText,
  getQuestionPoints,
  getQuestionText,
  isOpenEndedQuestion,
} from "@/lib/assessmentScoring";

interface AssessmentAnswersReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  test: any | null;
  onGraded?: () => void;
}

interface GradeDraft {
  points: string;
  feedback: string;
}

export function AssessmentAnswersReviewDialog({
  open,
  onOpenChange,
  test,
  onGraded,
}: AssessmentAnswersReviewDialogProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [retakingStudentId, setRetakingStudentId] = useState<string | null>(null);
  const [results, setResults] = useState<any[]>([]);
  const [answersByStudent, setAnswersByStudent] = useState<Record<string, any[]>>({});
  const [profilesMap, setProfilesMap] = useState<Record<string, any>>({});
  const [drafts, setDrafts] = useState<Record<string, GradeDraft>>({});

  const loadData = async () => {
    if (!test?.id) return;
    setLoading(true);
    try {
      const { data: examResults, error: resErr } = await (supabase as any)
        .from("exam_results")
        .select("*")
        .eq("test_id", test.id)
        .order("finished_at", { ascending: false });

      if (resErr) throw resErr;

      const questionIds = (test.questions || []).map((q: any) => q.id).filter(Boolean);
      const { data: answersData, error: ansErr } = questionIds.length
        ? await (supabase as any)
            .from("student_answers")
            .select("*")
            .in("question_id", questionIds)
        : { data: [], error: null };

      if (ansErr) throw ansErr;

      const studentIds = Array.from(
        new Set([
          ...(examResults || []).map((r: any) => r.student_id),
          ...(answersData || []).map((a: any) => a.student_id),
        ])
      ).filter(Boolean) as string[];

      let nextProfiles: Record<string, any> = {};
      if (studentIds.length > 0) {
        const { data: profs } = await (supabase as any)
          .from("profiles")
          .select("id, full_name, email")
          .in("id", studentIds);
        (profs || []).forEach((p: any) => {
          nextProfiles[p.id] = p;
        });
      }

      const grouped: Record<string, any[]> = {};
      const nextDrafts: Record<string, GradeDraft> = {};
      (answersData || []).forEach((a: any) => {
        if (!grouped[a.student_id]) grouped[a.student_id] = [];
        grouped[a.student_id].push(a);
        nextDrafts[a.id] = {
          points:
            a.points_awarded !== null && a.points_awarded !== undefined
              ? String(a.points_awarded)
              : "",
          feedback: a.teacher_feedback || "",
        };
      });

      // Ensure students who submitted answers even without an exam_results row still appear
      const existingResultIds = new Set((examResults || []).map((r: any) => r.student_id));
      const mergedResults = [...(examResults || [])];
      studentIds.forEach((sid) => {
        if (!existingResultIds.has(sid)) {
          mergedResults.push({
            student_id: sid,
            test_id: test.id,
            score: 0,
            max_score: 0,
            status: "completed",
            manual_grading_pending: true,
          });
        }
      });

      setProfilesMap(nextProfiles);
      setAnswersByStudent(grouped);
      setDrafts(nextDrafts);
      setResults(mergedResults);
    } catch (err: any) {
      toast({
        title: "Erro ao carregar respostas",
        description: err?.message || "Não foi possível carregar as respostas dos estudantes.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && test?.id) {
      loadData();
    }
  }, [open, test?.id]);

  const handleSaveStudentGrade = async (studentId: string) => {
    if (!test?.id || !user?.id) return;
    setSavingStudentId(studentId);
    try {
      const studentAnswers = answersByStudent[studentId] || [];
      const questions = test.questions || [];
      const updatedAnswersForScore: any[] = [];

      for (const ans of studentAnswers) {
        const question = questions.find((q: any) => q.id === ans.question_id);
        if (!question) continue;

        const draft = drafts[ans.id] || { points: "", feedback: "" };

        if (isOpenEndedQuestion(question)) {
          const maxPts = getQuestionPoints(question);
          const parsedPts = parseFloat(draft.points);
          const clampedPts = Number.isFinite(parsedPts)
            ? Math.min(maxPts, Math.max(0, parsedPts))
            : 0;

          const { error: updErr } = await (supabase as any)
            .from("student_answers")
            .update({
              points_awarded: clampedPts,
              teacher_feedback: draft.feedback.trim() || null,
              graded_by: user.id,
              graded_at: new Date().toISOString(),
            })
            .eq("id", ans.id);

          if (updErr) throw updErr;

          updatedAnswersForScore.push({ ...ans, points_awarded: clampedPts });
        } else {
          // Também permitir feedback docente em perguntas de múltipla escolha
          if (draft.feedback.trim() !== (ans.teacher_feedback || "")) {
            const { error: mcErr } = await (supabase as any)
              .from("student_answers")
              .update({
                teacher_feedback: draft.feedback.trim() || null,
                graded_by: user.id,
                graded_at: new Date().toISOString(),
              })
              .eq("id", ans.id);
            if (mcErr) throw mcErr;
          }
          updatedAnswersForScore.push(ans);
        }
      }

      const { totalScore, maxScore } = calculateGradedTotalScore(
        questions,
        updatedAnswersForScore
      );

      const { error: resUpdErr } = await (supabase as any)
        .from("exam_results")
        .upsert(
          {
            student_id: studentId,
            test_id: test.id,
            score: totalScore,
            max_score: maxScore,
            status: "completed",
            manual_grading_pending: false,
          },
          { onConflict: "student_id,test_id" }
        );

      if (resUpdErr) throw resUpdErr;

      // Notificar estudante automaticamente quando a correção manual/feedback é concluída
      await (supabase as any)
        .from("notifications")
        .insert({
          user_id: studentId,
          title: "Avaliação corrigida",
          message: `A tua avaliação "${test?.title || test?.name || "Avaliação"}" foi corrigida (${totalScore}/${maxScore} pontos). Consulta os resultados e comentários do docente.`,
          type: "general",
          link: "/student/results",
          metadata: {
            test_id: test.id,
            score: totalScore,
            max_score: maxScore,
          },
        })
        .then(undefined, () => undefined);

      toast({
        title: "Correção guardada!",
        description: `Nota atualizada para ${totalScore}/${maxScore} pontos e estudante notificado.`,
      });

      await loadData();
      if (onGraded) onGraded();
    } catch (err: any) {
      toast({
        title: "Erro ao guardar correção",
        description: err?.message || "Não foi possível guardar a cotação.",
        variant: "destructive",
      });
    } finally {
      setSavingStudentId(null);
    }
  };

  const handleAuthorizeRetake = async (studentId: string, studentName: string) => {
    if (!test?.id) return;
    setRetakingStudentId(studentId);
    try {
      await authorizeStudentRetake({
        studentId,
        testId: test.id,
        reason: "Repetição autorizada na revisão da avaliação",
      });
      toast({
        title: "Repetição autorizada",
        description: `${studentName} já pode repetir "${test?.title || test?.name || "esta avaliação"}".`,
      });
      await loadData();
      onGraded?.();
    } catch (err: any) {
      toast({
        title: "Erro ao mandar repetir",
        description: err?.message || "Não foi possível autorizar a repetição.",
        variant: "destructive",
      });
    } finally {
      setRetakingStudentId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Respostas e Correção — {test?.title || test?.name || "Avaliação"}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> A carregar respostas...
          </div>
        ) : results.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            Ainda nenhum estudante submeteu respostas para esta avaliação.
          </div>
        ) : (
          <div className="space-y-5">
            {results.map((res: any) => {
              const student = profilesMap[res.student_id];
              const studentAnswers = answersByStudent[res.student_id] || [];
              const questions = test?.questions || [];
              const hasOpen = questions.some((q: any) => isOpenEndedQuestion(q));

              const handleAuthorizeRetake = async (studentId: string, studentName: string) => {
    if (!test?.id) return;
    setRetakingStudentId(studentId);
    try {
      await authorizeStudentRetake({
        studentId,
        testId: test.id,
        reason: "Repetição autorizada na revisão da avaliação",
      });
      toast({
        title: "Repetição autorizada",
        description: `${studentName} já pode repetir "${test?.title || test?.name || "esta avaliação"}".`,
      });
      await loadData();
      onGraded?.();
    } catch (err: any) {
      toast({
        title: "Erro ao mandar repetir",
        description: err?.message || "Não foi possível autorizar a repetição.",
        variant: "destructive",
      });
    } finally {
      setRetakingStudentId(null);
    }
  };

  return (
                <Card key={res.student_id} className="border-primary/20">
                  <CardContent className="p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                          <User className="h-4 w-4 text-primary" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold">
                            {student?.full_name || "Estudante"}
                          </p>
                          {student?.email && (
                            <p className="text-xs text-muted-foreground">{student.email}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {res.manual_grading_pending && (
                          <Badge className="bg-amber-500/15 text-amber-700 border-0 text-[10px]">
                            Correção pendente
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-xs font-semibold">
                          Nota: {res.score ?? 0}/{res.max_score ?? 0} pt
                        </Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={retakingStudentId === res.student_id}
                          onClick={() => handleAuthorizeRetake(res.student_id, student?.full_name || "Estudante")}
                          className="h-7 text-xs gap-1"
                        >
                          <RotateCcw className={`h-3 w-3 ${retakingStudentId === res.student_id ? "animate-spin" : ""}`} />
                          {retakingStudentId === res.student_id ? "A libertar..." : "Mandar Repetir"}
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {questions.map((q: any, idx: number) => {
                        const ans = studentAnswers.find((a) => a.question_id === q.id);
                        const maxPts = getQuestionPoints(q);
                        const openQ = isOpenEndedQuestion(q);

                        if (openQ) {
                          const draft = ans ? drafts[ans.id] || { points: "", feedback: "" } : null;
                          const handleAuthorizeRetake = async (studentId: string, studentName: string) => {
    if (!test?.id) return;
    setRetakingStudentId(studentId);
    try {
      await authorizeStudentRetake({
        studentId,
        testId: test.id,
        reason: "Repetição autorizada na revisão da avaliação",
      });
      toast({
        title: "Repetição autorizada",
        description: `${studentName} já pode repetir "${test?.title || test?.name || "esta avaliação"}".`,
      });
      await loadData();
      onGraded?.();
    } catch (err: any) {
      toast({
        title: "Erro ao mandar repetir",
        description: err?.message || "Não foi possível autorizar a repetição.",
        variant: "destructive",
      });
    } finally {
      setRetakingStudentId(null);
    }
  };

  return (
                            <div
                              key={q.id}
                              className="p-3 rounded-lg bg-muted/40 border space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-medium flex items-center gap-1.5">
                                  <AlignLeft className="h-3.5 w-3.5 text-primary shrink-0" />
                                  {idx + 1}. {getQuestionText(q)}
                                </p>
                                <Badge variant="secondary" className="text-[10px]">
                                  Aberta · máx {maxPts} pt
                                </Badge>
                              </div>

                              <div className="rounded-md bg-background border p-2.5 text-sm whitespace-pre-wrap">
                                {ans?.text_answer?.trim() ? (
                                  ans.text_answer
                                ) : (
                                  <span className="text-muted-foreground italic">
                                    Sem resposta escrita submetida.
                                  </span>
                                )}
                              </div>

                              {ans && draft && (
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end pt-1">
                                  <div>
                                    <Label className="text-xs">Cotação (0 – {maxPts})</Label>
                                    <Input
                                      type="number"
                                      min="0"
                                      max={maxPts}
                                      step="0.5"
                                      value={draft.points}
                                      onChange={(e) =>
                                        setDrafts((prev) => ({
                                          ...prev,
                                          [ans.id]: { ...draft, points: e.target.value },
                                        }))
                                      }
                                      className="h-8 text-sm"
                                      placeholder="0"
                                    />
                                  </div>
                                  <div className="sm:col-span-3">
                                    <Label className="text-xs">Comentário / Feedback (opcional)</Label>
                                    <Textarea
                                      rows={1}
                                      value={draft.feedback}
                                      onChange={(e) =>
                                        setDrafts((prev) => ({
                                          ...prev,
                                          [ans.id]: { ...draft, feedback: e.target.value },
                                        }))
                                      }
                                      placeholder="Observação para o estudante..."
                                      className="min-h-[32px] text-xs"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        }

                        const selectedOpt = q.question_options?.find(
                          (o: any) => o.id === ans?.selected_option_id
                        );
                        const correctOpt = q.question_options?.find((o: any) => o.is_correct);
                        const isCorrect = Boolean(
                          selectedOpt && correctOpt && selectedOpt.id === correctOpt.id
                        );
                        const mcDraft = ans ? drafts[ans.id] || { points: "", feedback: "" } : null;

                        return (
                          <div
                            key={q.id}
                            className="p-3 rounded-lg bg-muted/30 border space-y-2"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="space-y-1">
                                <p className="text-sm font-medium">
                                  {idx + 1}. {getQuestionText(q)}
                                </p>
                                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                                  {isCorrect ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                  ) : (
                                    <XCircle className="h-3.5 w-3.5 text-destructive shrink-0" />
                                  )}
                                  Resposta:{" "}
                                  <span className="font-medium text-foreground">
                                    {selectedOpt ? getOptionText(selectedOpt) : "Não respondida"}
                                  </span>
                                </p>
                                {!isCorrect && correctOpt && (
                                  <p className="text-xs text-emerald-700">
                                    Correta: {getOptionText(correctOpt)}
                                  </p>
                                )}
                              </div>
                              <Badge variant="outline" className="text-[10px] shrink-0">
                                {isCorrect ? maxPts : 0}/{maxPts} pt
                              </Badge>
                            </div>
                            {ans && mcDraft && (
                              <div>
                                <Input
                                  value={mcDraft.feedback}
                                  onChange={(e) =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [ans.id]: { ...mcDraft, feedback: e.target.value },
                                    }))
                                  }
                                  placeholder="Comentário / explicação opcional para o estudante..."
                                  className="h-7 text-xs bg-background"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {studentAnswers.length > 0 && (
                      <div className="flex justify-end pt-1">
                        <Button
                          size="sm"
                          onClick={() => handleSaveStudentGrade(res.student_id)}
                          disabled={savingStudentId === res.student_id}
                          className="gap-1.5"
                        >
                          {savingStudentId === res.student_id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          {hasOpen ? "Guardar Correção & Notificar" : "Guardar Feedback & Notificar"}
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
