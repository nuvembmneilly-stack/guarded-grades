import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { ClipboardCheck, Play, CheckCircle2, XCircle, ArrowLeft } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export default function StudentSelfAssessments() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeAssessment, setActiveAssessment] = useState<any>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentQ, setCurrentQ] = useState(0);
  const [result, setResult] = useState<{ score: number; max: number } | null>(null);
  const [showCorrections, setShowCorrections] = useState(false);

  const { data: enrolledSubjectIds = [] } = useQuery({
    queryKey: ["student-enrolled-subs", user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("enrollments").select("subject_id").eq("student_id", user!.id);
      return (data || []).map(e => e.subject_id);
    },
    enabled: !!user,
  });

  const { data: assessments = [], isLoading } = useQuery({
    queryKey: ["student-self-assessments", enrolledSubjectIds],
    queryFn: async () => {
      if (!enrolledSubjectIds.length) return [];
      const { data: mods } = await supabase.from("modules").select("id").in("subject_id", enrolledSubjectIds);
      if (!mods?.length) return [];
      const modIds = mods.map(m => m.id);
      const { data } = await supabase
        .from("self_assessments")
        .select("*, modules(title, subjects(name)), self_assessment_questions(id)")
        .in("module_id", modIds);
      return data || [];
    },
    enabled: enrolledSubjectIds.length > 0,
  });

  const { data: myAttempts = [] } = useQuery({
    queryKey: ["student-sa-attempts", user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("self_assessment_attempts").select("*").eq("student_id", user!.id);
      return data || [];
    },
    enabled: !!user,
  });

  const startAssessment = async (assessment: any) => {
    const { data: qs } = await supabase
      .from("self_assessment_questions")
      .select("*, self_assessment_options(*)")
      .eq("assessment_id", assessment.id)
      .order("order_index");
    setQuestions(qs || []);
    setActiveAssessment(assessment);
    setAnswers({});
    setCurrentQ(0);
    setResult(null);
    setShowCorrections(false);
  };

  const submitAssessment = useMutation({
    mutationFn: async () => {
      let score = 0, maxScore = questions.length;
      questions.forEach(q => {
        const selected = answers[q.id];
        const correct = q.self_assessment_options?.find((o: any) => o.is_correct);
        if (selected && correct && selected === correct.id) score++;
      });
      const { error } = await supabase.from("self_assessment_attempts").insert({
        assessment_id: activeAssessment.id, student_id: user!.id, score, max_score: maxScore,
      });
      if (error) throw error;
      return { score, max: maxScore };
    },
    onSuccess: (data) => {
      setResult(data);
      setShowCorrections(true);
      queryClient.invalidateQueries({ queryKey: ["student-sa-attempts"] });
      toast.success(`Resultado: ${data.score}/${data.max}`);
    },
  });

  if (activeAssessment && !showCorrections) {
    const q = questions[currentQ];
    return (
      <DashboardLayout role="student">
        <div className="mb-4">
          <Button variant="ghost" onClick={() => setActiveAssessment(null)} className="gap-2"><ArrowLeft className="h-4 w-4" /> Voltar</Button>
        </div>
        <div className="max-w-2xl mx-auto">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-heading font-bold text-lg">{activeAssessment.title}</h2>
            <span className="text-xs text-muted-foreground">Questão {currentQ + 1} de {questions.length}</span>
          </div>
          <Progress value={((currentQ + 1) / Math.max(questions.length, 1)) * 100} className="h-2 mb-6" />
          {q && (
            <Card>
              <CardContent className="p-6">
                <h3 className="text-base font-semibold mb-4">{q.question_text}</h3>
                <RadioGroup value={answers[q.id] || ""} onValueChange={v => setAnswers(prev => ({ ...prev, [q.id]: v }))}>
                  <div className="space-y-3">
                    {q.self_assessment_options?.sort((a: any, b: any) => a.order_index - b.order_index).map((opt: any) => (
                      <div key={opt.id} className="flex items-center space-x-3 p-3 rounded-lg border hover:bg-muted/50 transition-colors">
                        <RadioGroupItem value={opt.id} id={opt.id} />
                        <Label htmlFor={opt.id} className="cursor-pointer flex-1">{opt.option_text}</Label>
                      </div>
                    ))}
                  </div>
                </RadioGroup>
              </CardContent>
            </Card>
          )}
          <div className="flex justify-between mt-4">
            <Button variant="outline" onClick={() => setCurrentQ(Math.max(0, currentQ - 1))} disabled={currentQ === 0}>Anterior</Button>
            {currentQ === questions.length - 1 ? (
              <Button onClick={() => submitAssessment.mutate()} disabled={submitAssessment.isPending} className="bg-secondary hover:bg-secondary/90">
                Submeter
              </Button>
            ) : (
              <Button onClick={() => setCurrentQ(currentQ + 1)}>Seguinte</Button>
            )}
          </div>
        </div>
      </DashboardLayout>
    );
  }

  if (showCorrections && result) {
    return (
      <DashboardLayout role="student">
        <div className="max-w-2xl mx-auto">
          <Card className="mb-6">
            <CardContent className="p-6 text-center">
              <div className={`text-4xl font-heading font-bold mb-2 ${result.score / result.max >= 0.5 ? "text-success" : "text-destructive"}`}>
                {result.score}/{result.max}
              </div>
              <p className="text-sm text-muted-foreground">
                {result.score / result.max >= 0.5 ? "Bom trabalho! 🎉" : "Continua a tentar! 💪"}
              </p>
            </CardContent>
          </Card>
          <div className="space-y-3">
            {questions.map((q, i) => {
              const correct = q.self_assessment_options?.find((o: any) => o.is_correct);
              const selected = answers[q.id];
              const isCorrect = selected === correct?.id;
              return (
                <Card key={q.id} className={isCorrect ? "border-success/30" : "border-destructive/30"}>
                  <CardContent className="p-4">
                    <div className="flex items-start gap-2 mb-2">
                      {isCorrect ? <CheckCircle2 className="h-5 w-5 text-success shrink-0 mt-0.5" /> : <XCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />}
                      <p className="text-sm font-medium">{i + 1}. {q.question_text}</p>
                    </div>
                    {!isCorrect && correct && (
                      <p className="text-xs text-muted-foreground ml-7">Resposta correta: {correct.option_text}</p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
          <Button className="mt-6 w-full" onClick={() => { setActiveAssessment(null); setShowCorrections(false); }}>Voltar às Autoavaliações</Button>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout role="student">
      <PageHeader title="Autoavaliações" subtitle="Testa os teus conhecimentos sem impacto na nota final" />
      {isLoading && <p className="text-sm text-muted-foreground">A carregar...</p>}
      {!isLoading && assessments.length === 0 && <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhuma autoavaliação disponível.</CardContent></Card>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {assessments.map((a: any) => {
          const attempts = myAttempts.filter((at: any) => at.assessment_id === a.id);
          const canRetry = attempts.length < a.max_attempts;
          const bestScore = attempts.length > 0 ? Math.max(...attempts.map((at: any) => at.score || 0)) : null;
          return (
            <Card key={a.id} className="hover:shadow-elevated transition-shadow">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div className="h-10 w-10 rounded-lg bg-secondary/10 flex items-center justify-center">
                    <ClipboardCheck className="h-5 w-5 text-secondary" />
                  </div>
                  <Badge variant="outline" className="text-[10px]">{a.self_assessment_questions?.length || 0} questões</Badge>
                </div>
                <div>
                  <h4 className="font-semibold text-sm">{a.title}</h4>
                  <p className="text-xs text-muted-foreground">{(a as any).modules?.subjects?.name} · {(a as any).modules?.title}</p>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Tentativas: {attempts.length}/{a.max_attempts}</span>
                  {bestScore !== null && <span className="font-medium">Melhor: {bestScore}/{a.self_assessment_questions?.length || 0}</span>}
                </div>
                <Button onClick={() => startAssessment(a)} disabled={!canRetry} className="w-full" size="sm" variant={canRetry ? "default" : "outline"}>
                  {canRetry ? <><Play className="h-3.5 w-3.5 mr-1.5" /> {attempts.length > 0 ? "Repetir" : "Iniciar"}</> : "Limite atingido"}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </DashboardLayout>
  );
}
