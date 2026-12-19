import { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Clock, Shield, Trash2, ChevronDown, ChevronUp, CheckCircle2, FileText, AlertCircle, AlignLeft, ClipboardCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  QuestionBuilderList,
  createEmptyDraftQuestion,
  type DraftQuestion,
} from "@/components/assessments/QuestionBuilderList";
import { AssessmentAnswersReviewDialog } from "@/components/assessments/AssessmentAnswersReviewDialog";
import { getOptionText, getQuestionText, isOpenEndedQuestion } from "@/lib/assessmentScoring";

export default function ProfessorExams() {
  const { user, roles } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [expandedExam, setExpandedExam] = useState<string | null>(null);
  const [reviewExam, setReviewExam] = useState<any | null>(null);
  const [examType, setExamType] = useState<"exam" | "retake" | "external">("exam");
  const [form, setForm] = useState({ title: "", description: "", subjectId: "", duration: "120", startDate: "", endDate: "", shuffleQuestions: true, shuffleOptions: true });
  const [questions, setQuestions] = useState<DraftQuestion[]>([createEmptyDraftQuestion(2)]);

  // Carregar disciplinas atribuídas ao docente (ou todas caso seja Administrador)
  const { data: subjects = [] } = useQuery({
    queryKey: ["prof-subjects-exams", user?.id, roles.includes("admin")],
    queryFn: async () => {
      if (roles.includes("admin")) {
        const { data: allSubs } = await (supabase as any)
          .from("subjects")
          .select("id, name")
          .order("name");
        return allSubs || [];
      }

      const { data } = await (supabase as any)
        .from("subjects")
        .select("id, name")
        .eq("professor_id", user!.id)
        .order("name");

      if (!data || data.length === 0) {
        const { data: allSubs } = await (supabase as any)
          .from("subjects")
          .select("id, name")
          .order("name");
        return allSubs || [];
      }
      return data;
    },
    enabled: !!user,
  });

  // Carregar exames
  const { data: exams = [], isLoading } = useQuery({
    queryKey: ["prof-exams", user?.id, subjects],
    queryFn: async () => {
      const subIds = (subjects as any[]).map((s: any) => s.id);
      let query = (supabase as any)
        .from("tests")
        .select("*, subjects(name), questions(id, title, question_text, question_type, points, order_index, question_options(id, text, option_text, is_correct, order_index))")
        .eq("test_type", "exam")
        .order("created_at", { ascending: false });

      if (subIds.length > 0 && !roles.includes("admin")) {
        query = query.in("subject_id", subIds);
      }

      const { data, error } = await query;
      if (error) {
        console.error("Erro ao carregar exames:", error);
        return [];
      }

      return (data || []).map((e: any) => ({
        ...e,
        questionCount: e.questions?.length || e.questions_count || 0
      }));
    },
    enabled: !!user,
  });

  const getExamTypeLabel = (type: string) => {
    if (type === "retake") return "Recorrência";
    if (type === "external") return "Externo";
    return "Normal";
  };

  const getExamTypeBadgeColor = (type: string) => {
    if (type === "retake") return "bg-orange-100 text-orange-700";
    if (type === "external") return "bg-purple-100 text-purple-700";
    return "bg-blue-100 text-blue-700";
  };

  const createExam = useMutation({
    mutationFn: async () => {
      if (!form.subjectId) {
        throw new Error("Por favor, selecione uma disciplina para o exame.");
      }

      const validQuestions = questions.filter(q => q.title.trim() !== "");
      if (validQuestions.length === 0) {
        throw new Error("Adicione pelo menos uma pergunta com enunciado para o exame.");
      }

      // Validar opções de cada pergunta de múltipla escolha
      for (let i = 0; i < validQuestions.length; i++) {
        const q = validQuestions[i];
        if (q.questionType === "short_answer") continue;
        const validOpts = q.options.filter(o => o.text.trim() !== "");
        if (validOpts.length < 2) {
          throw new Error(`A Pergunta ${i + 1} precisa de pelo menos 2 opções de resposta preenchidas.`);
        }
        const hasCorrect = validOpts.some(o => o.isCorrect);
        if (!hasCorrect) {
          validOpts[0].isCorrect = true;
        }
      }

      const titleAuto = examType === "retake"
        ? `Exame de Recorrência${form.title ? ` — ${form.title}` : ""}`
        : examType === "external"
          ? `Exame Externo${form.title ? ` — ${form.title}` : ""}`
          : `Exame Normal${form.title ? ` — ${form.title}` : ""}`;

      const { data: exam, error } = await (supabase as any).from("tests").insert({
        title: titleAuto,
        name: titleAuto,
        description: form.description || null,
        subject_id: form.subjectId,
        duration_minutes: parseInt(form.duration) || 120,
        is_secure: true,
        shuffle_questions: form.shuffleQuestions,
        shuffle_options: form.shuffleOptions,
        test_type: "exam",
        assessment_type: examType,
        assessment_number: 1,
        questions_count: validQuestions.length,
        created_by: user!.id,
        start_date: form.startDate ? new Date(form.startDate).toISOString() : null,
        end_date: form.endDate ? new Date(form.endDate).toISOString() : null,
      }).select().single();

      if (error) {
        console.error("Erro ao inserir exame em tests:", error);
        throw error;
      }

      // Inserir perguntas e opções
      for (let i = 0; i < validQuestions.length; i++) {
        const q = validQuestions[i];
        const { data: question, error: qErr } = await (supabase as any).from("questions").insert({
          test_id: exam.id,
          title: q.title.trim(),
          question_text: q.title.trim(),
          question_type: q.questionType,
          points: q.points || 2,
          order_index: i,
        }).select().single();

        if (qErr) {
          console.error("Erro ao inserir pergunta do exame:", qErr);
          throw new Error(`Erro ao salvar pergunta ${i + 1}: ${qErr.message}`);
        }

        if (q.questionType === "short_answer") continue;

        for (let j = 0; j < q.options.length; j++) {
          const o = q.options[j];
          if (!o.text.trim()) continue;
          const { error: optErr } = await (supabase as any).from("question_options").insert({
            question_id: question.id,
            text: o.text.trim(),
            option_text: o.text.trim(),
            is_correct: o.isCorrect,
            order_index: j,
          });

          if (optErr) {
            console.error("Erro ao inserir opção do exame:", optErr);
            throw new Error(`Erro ao salvar opção da pergunta ${i + 1}: ${optErr.message}`);
          }
        }
      }

      return exam;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prof-exams"] });
      setOpen(false);
      setForm({ title: "", description: "", subjectId: "", duration: "120", startDate: "", endDate: "", shuffleQuestions: true, shuffleOptions: true });
      setQuestions([createEmptyDraftQuestion(2)]);
      toast({ title: "Exame criado com sucesso!", description: "O exame supervisionado já está configurado." });
    },
    onError: (e: any) => {
      toast({
        title: "Erro ao criar exame",
        description: e.message || "Ocorreu um erro ao guardar o exame.",
        variant: "destructive"
      });
    },
  });

  const deleteExam = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("tests").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prof-exams"] });
      toast({ title: "Exame eliminado com sucesso." });
    },
    onError: (e: any) => {
      toast({ title: "Erro ao eliminar exame", description: e.message, variant: "destructive" });
    }
  });

  const getStatus = (e: any) => {
    const now = new Date();
    if (e.end_date && new Date(e.end_date) < now) return "Concluído";
    if (e.start_date && new Date(e.start_date) > now) return "Agendado";
    if (e.start_date && e.end_date) return "Em curso";
    return "Disponível";
  };

  return (
    <DashboardLayout role="professor">
      <PageHeader
        title="Exames"
        subtitle="Exame Normal, Recorrência e Externo"
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="h-4 w-4" /> Novo Exame
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Criar Exame</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">

                {/* Tipo de exame */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setExamType("exam")}
                    className={`p-3 rounded-lg border text-sm font-medium transition-colors ${examType === "exam" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}
                  >
                    Normal
                  </button>
                  <button
                    type="button"
                    onClick={() => setExamType("retake")}
                    className={`p-3 rounded-lg border text-sm font-medium transition-colors ${examType === "retake" ? "border-orange-500 bg-orange-50 text-orange-700" : "hover:bg-muted"}`}
                  >
                    Recorrência
                  </button>
                  <button
                    type="button"
                    onClick={() => setExamType("external")}
                    className={`p-3 rounded-lg border text-sm font-medium transition-colors ${examType === "external" ? "border-purple-500 bg-purple-50 text-purple-700" : "hover:bg-muted"}`}
                  >
                    Externo
                  </button>
                </div>

                <div>
                  <Label>Disciplina</Label>
                  <Select value={form.subjectId} onValueChange={v => setForm(f => ({ ...f, subjectId: v }))}>
                    <SelectTrigger>
                      <SelectValue placeholder={subjects.length === 0 ? "A carregar disciplinas..." : "Selecionar disciplina"} />
                    </SelectTrigger>
                    <SelectContent>
                      {(subjects as any[]).map((s: any) => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label>Título adicional (opcional)</Label>
                  <Input
                    value={form.title}
                    onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                    placeholder="Ex: Época Normal de Exames"
                  />
                </div>

                <div>
                  <Label>Instruções do Exame</Label>
                  <Textarea
                    value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                    placeholder="Orientações e regulamento para o exame..."
                    rows={2}
                  />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <Label>Duração (min)</Label>
                    <Input
                      type="number"
                      min="15"
                      value={form.duration}
                      onChange={e => setForm(f => ({ ...f, duration: e.target.value }))}
                    />
                  </div>
                  <div>
                    <Label>Data de Início</Label>
                    <Input
                      type="datetime-local"
                      value={form.startDate}
                      onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))}
                    />
                  </div>
                  <div>
                    <Label>Data de Fim</Label>
                    <Input
                      type="datetime-local"
                      value={form.endDate}
                      onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center gap-2">
                  <Shield className="h-4 w-4 text-emerald-600" />
                  <p className="text-xs text-emerald-800">
                    Todos os exames possuem <strong>supervisão contínua ativada</strong> (reconhecimento facial, captura periódica de fotos e deteção de saída de aba).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="exam-shuffle-q" className="text-xs cursor-pointer">
                      Baralhar perguntas por estudante
                    </Label>
                    <Switch
                      id="exam-shuffle-q"
                      checked={form.shuffleQuestions}
                      onCheckedChange={(v) => setForm((f) => ({ ...f, shuffleQuestions: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="exam-shuffle-o" className="text-xs cursor-pointer">
                      Baralhar opções por estudante
                    </Label>
                    <Switch
                      id="exam-shuffle-o"
                      checked={form.shuffleOptions}
                      onCheckedChange={(v) => setForm((f) => ({ ...f, shuffleOptions: v }))}
                    />
                  </div>
                </div>

                {/* Perguntas */}
                <QuestionBuilderList
                  questions={questions}
                  onChange={setQuestions}
                  defaultPoints={2}
                  subjectId={form.subjectId}
                />

                <Button
                  onClick={() => createExam.mutate()}
                  disabled={!form.subjectId || createExam.isPending}
                  className="w-full gradient-accent text-white"
                >
                  {createExam.isPending
                    ? "A criar exame..."
                    : `Criar ${examType === "retake" ? "Exame de Recorrência" : examType === "external" ? "Exame Externo" : "Exame Normal"}`}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        }
      />

      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar exames...</p>}
        {!isLoading && (exams as any[]).length === 0 && (
          <Card>
            <CardContent className="p-8 text-center text-muted-foreground">
              Nenhum exame criado ainda. Clique em "Novo Exame" para agendar um exame normal, de recorrência ou externo.
            </CardContent>
          </Card>
        )}
        {(exams as any[]).map((e: any) => {
          const status = getStatus(e);
          return (
            <Card key={e.id} className="hover:shadow-elevated transition-shadow">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="text-sm font-semibold">{e.title || e.name}</h4>
                      <Badge className={`${getExamTypeBadgeColor(e.assessment_type)} border-0 text-[9px]`}>
                        {getExamTypeLabel(e.assessment_type)}
                      </Badge>
                      <Badge className="bg-emerald-100 text-emerald-700 border-0 text-[9px]">
                        <Shield className="h-3 w-3 mr-0.5" /> Anti-Cola
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {e.subjects?.name || "Disciplina"} · {e.questionCount} {e.questionCount === 1 ? "pergunta" : "perguntas"} · {e.duration_minutes} min
                    </p>
                    {e.start_date && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Início: {new Date(e.start_date).toLocaleString("pt-PT")}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      onClick={() => setReviewExam(e)}
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" /> Respostas
                    </Button>
                    <Badge
                      variant={status === "Agendado" ? "default" : status === "Concluído" ? "outline" : "secondary"}
                      className="text-[10px]"
                    >
                      {status}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => setExpandedExam(expandedExam === e.id ? null : e.id)}
                    >
                      {expandedExam === e.id ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10"
                      onClick={() => {
                        if (confirm("Tem certeza que deseja eliminar este exame?")) {
                          deleteExam.mutate(e.id);
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                {expandedExam === e.id && (
                  <div className="mt-4 space-y-3 border-t pt-4">
                    {e.description && <p className="text-sm text-muted-foreground mb-2">{e.description}</p>}
                    {(!e.questions || e.questions.length === 0) ? (
                      <p className="text-xs text-muted-foreground">Sem perguntas registadas para este exame.</p>
                    ) : (
                      e.questions.map((q: any, i: number) => (
                        <div key={q.id} className="p-3 rounded-lg bg-muted/50">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-sm font-medium">{i + 1}. {getQuestionText(q)}</p>
                            <div className="flex items-center gap-1.5">
                              <Badge variant="secondary" className="text-[10px]">
                                {isOpenEndedQuestion(q) ? "Pergunta Aberta" : "Múltipla Escolha"}
                              </Badge>
                              <Badge variant="outline" className="text-[10px]">{q.points || 2} pt</Badge>
                            </div>
                          </div>
                          {isOpenEndedQuestion(q) ? (
                            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                              <AlignLeft className="h-3.5 w-3.5 text-primary shrink-0" />
                              Resposta livre dissertativa pelo estudante.
                            </p>
                          ) : (
                            <div className="space-y-1">
                              {q.question_options?.map((o: any) => (
                                <div
                                  key={o.id}
                                  className={`text-xs flex items-center gap-2 p-1.5 rounded ${o.is_correct ? "text-green-700 bg-green-50 font-medium" : "text-muted-foreground"}`}
                                >
                                  {o.is_correct ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-green-600 shrink-0" />
                                  ) : (
                                    <div className="h-3.5 w-3.5 rounded-full border border-gray-300 shrink-0" />
                                  )}
                                  <span>{getOptionText(o)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <AssessmentAnswersReviewDialog
        open={!!reviewExam}
        onOpenChange={(isOpen) => {
          if (!isOpen) setReviewExam(null);
        }}
        test={reviewExam}
        onGraded={() => qc.invalidateQueries({ queryKey: ["prof-exams"] })}
      />
    </DashboardLayout>
  );
}
