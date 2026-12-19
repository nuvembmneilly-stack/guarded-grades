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
import { Plus, Clock, Trash2, ChevronDown, ChevronUp, CheckCircle2, Upload, FileText, AlertCircle, AlignLeft, ClipboardCheck } from "lucide-react";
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

export default function ProfessorTests() {
  const { user, roles } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [expandedTest, setExpandedTest] = useState<string | null>(null);
  const [reviewTest, setReviewTest] = useState<any | null>(null);
  const [assessmentType, setAssessmentType] = useState<"test" | "fieldwork">("test");
  const [assessmentNumber, setAssessmentNumber] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState({ title: "", description: "", subjectId: "", duration: "30", isSecure: false, shuffleQuestions: false, shuffleOptions: false });
  const [questions, setQuestions] = useState<DraftQuestion[]>([createEmptyDraftQuestion(1)]);
  const [fieldworkFile, setFieldworkFile] = useState<File | null>(null);

  // Carregar disciplinas atribuídas ao professor (ou todas caso seja Administrador)
  const { data: subjects = [] } = useQuery({
    queryKey: ["prof-subjects-tests", user?.id, roles.includes("admin")],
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

  // Carregar avaliações
  const { data: tests = [], isLoading } = useQuery({
    queryKey: ["prof-tests", user?.id, subjects],
    queryFn: async () => {
      const subIds = (subjects as any[]).map((s: any) => s.id);
      let query = (supabase as any)
        .from("tests")
        .select("*, subjects(name), questions(id, title, question_text, question_type, points, order_index, question_options(id, text, option_text, is_correct, order_index))")
        .neq("test_type", "exam")
        .order("created_at", { ascending: false });

      if (subIds.length > 0 && !roles.includes("admin")) {
        query = query.in("subject_id", subIds);
      }

      const { data, error } = await query;
      if (error) {
        console.error("Erro ao carregar testes:", error);
        return [];
      }

      return (data || []).map((t: any) => ({
        ...t,
        questionCount: t.questions?.length || t.questions_count || 0
      }));
    },
    enabled: !!user,
  });

  const createTest = useMutation({
    mutationFn: async () => {
      if (!form.subjectId) {
        throw new Error("Por favor, selecione uma disciplina.");
      }

      if (assessmentType === "fieldwork" && !fieldworkFile) {
        throw new Error("Selecione um ficheiro PDF para o trabalho de campo.");
      }

      const validQuestions = questions.filter(q => q.title.trim() !== "");
      if (assessmentType === "test" && validQuestions.length === 0) {
        throw new Error("Adicione pelo menos uma pergunta com enunciado para o teste.");
      }

      // Validar opções de cada pergunta de múltipla escolha
      if (assessmentType === "test") {
        for (let i = 0; i < validQuestions.length; i++) {
          const q = validQuestions[i];
          if (q.questionType === "short_answer") continue;
          const validOpts = q.options.filter(o => o.text.trim() !== "");
          if (validOpts.length < 2) {
            throw new Error(`A Pergunta ${i + 1} precisa de pelo menos 2 opções de resposta preenchidas.`);
          }
          const hasCorrect = validOpts.some(o => o.isCorrect);
          if (!hasCorrect) {
            // Marca a primeira como correta automaticamente se nenhuma foi marcada
            validOpts[0].isCorrect = true;
          }
        }
      }

      const titleAuto = assessmentType === "fieldwork"
        ? `Avaliação 3 — Trabalho de Campo${form.title ? `: ${form.title}` : ""}`
        : `Teste ${assessmentNumber}${form.title ? `: ${form.title}` : ""}`;

      // Inserir avaliação na tabela tests
      const { data: test, error } = await (supabase as any).from("tests").insert({
        title: titleAuto,
        name: titleAuto,
        description: form.description || null,
        subject_id: form.subjectId,
        duration_minutes: assessmentType === "fieldwork" ? 0 : (parseInt(form.duration) || 30),
        is_secure: form.isSecure,
        shuffle_questions: form.shuffleQuestions,
        shuffle_options: form.shuffleOptions,
        test_type: assessmentType === "fieldwork" ? "fieldwork" : "test",
        assessment_number: assessmentNumber,
        assessment_type: assessmentType,
        questions_count: assessmentType === "fieldwork" ? 0 : validQuestions.length,
        created_by: user!.id,
      }).select().single();

      if (error) throw error;

      // Upload do PDF caso seja trabalho de campo
      if (assessmentType === "fieldwork" && fieldworkFile) {
        const safeName = fieldworkFile.name.replace(/\s+/g, "_");
        const path = `${user!.id}/${test.id}/${Date.now()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from("materials").upload(path, fieldworkFile, {
          contentType: fieldworkFile.type || "application/pdf",
          upsert: false,
        });

        if (uploadError) {
          console.warn("Aviso upload de arquivo:", uploadError);
        }

        const { data: { publicUrl } } = supabase.storage.from("materials").getPublicUrl(path);
        await (supabase as any).from("assessment_documents").insert({
          test_id: test.id,
          file_name: fieldworkFile.name,
          file_url: publicUrl || path,
          uploaded_by: user!.id,
        });
      }

      // Inserir perguntas e opções para testes normais
      if (assessmentType === "test") {
        for (let i = 0; i < validQuestions.length; i++) {
          const q = validQuestions[i];
          const { data: question, error: qErr } = await (supabase as any).from("questions").insert({
            test_id: test.id,
            title: q.title.trim(),
            question_text: q.title.trim(),
            question_type: q.questionType,
            points: q.points || 1,
            order_index: i,
          }).select().single();

          if (qErr) {
            console.error("Erro ao inserir pergunta:", qErr);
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
              console.error("Erro ao inserir opção:", optErr);
              throw new Error(`Erro ao salvar opção da pergunta ${i + 1}: ${optErr.message}`);
            }
          }
        }
      }

      return test;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prof-tests"] });
      setOpen(false);
      setForm({ title: "", description: "", subjectId: "", duration: "30", isSecure: false, shuffleQuestions: false, shuffleOptions: false });
      setQuestions([createEmptyDraftQuestion(1)]);
      setFieldworkFile(null);
      toast({ title: "Avaliação criada com sucesso!", description: "O teste já está disponível para os alunos." });
    },
    onError: (e: any) => {
      toast({
        title: "Erro ao criar avaliação",
        description: e.message || "Ocorreu um erro ao guardar a avaliação.",
        variant: "destructive"
      });
    },
  });

  const deleteTest = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("tests").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prof-tests"] });
      toast({ title: "Avaliação eliminada com sucesso." });
    },
    onError: (e: any) => {
      toast({ title: "Erro ao eliminar", description: e.message, variant: "destructive" });
    }
  });

  return (
    <DashboardLayout role="professor">
      <PageHeader
        title="Avaliações"
        subtitle="Teste 1, Teste 2 e Trabalho de Campo"
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="h-4 w-4" /> Nova Avaliação
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Criar Avaliação</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">

                {/* Tipo de avaliação */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => { setAssessmentType("test"); setAssessmentNumber(1); }}
                    className={`p-3 rounded-lg border text-sm font-medium transition-colors ${assessmentType === "test" && assessmentNumber === 1 ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}
                  >
                    Teste 1
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAssessmentType("test"); setAssessmentNumber(2); }}
                    className={`p-3 rounded-lg border text-sm font-medium transition-colors ${assessmentType === "test" && assessmentNumber === 2 ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}
                  >
                    Teste 2
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAssessmentType("fieldwork"); setAssessmentNumber(3); }}
                    className={`p-3 rounded-lg border text-sm font-medium transition-colors ${assessmentType === "fieldwork" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}
                  >
                    Trabalho de Campo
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
                    placeholder="Ex: Matéria do 1º Semestre"
                  />
                </div>

                <div>
                  <Label>Descrição / Instruções</Label>
                  <Textarea
                    value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                    placeholder="Instruções para os estudantes..."
                    rows={3}
                  />
                </div>

                {assessmentType === "test" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label>Duração (minutos)</Label>
                        <Input
                          type="number"
                          min="5"
                          value={form.duration}
                          onChange={e => setForm(f => ({ ...f, duration: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="test-shuffle-q" className="text-xs cursor-pointer">
                          Baralhar perguntas por estudante
                        </Label>
                        <Switch
                          id="test-shuffle-q"
                          checked={form.shuffleQuestions}
                          onCheckedChange={(v) => setForm((f) => ({ ...f, shuffleQuestions: v }))}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="test-shuffle-o" className="text-xs cursor-pointer">
                          Baralhar opções por estudante
                        </Label>
                        <Switch
                          id="test-shuffle-o"
                          checked={form.shuffleOptions}
                          onCheckedChange={(v) => setForm((f) => ({ ...f, shuffleOptions: v }))}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {assessmentType === "fieldwork" && (
                  <div className="space-y-2">
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center gap-2">
                      <Upload className="h-4 w-4 text-blue-600" />
                      <p className="text-xs text-blue-700">
                        O documento PDF carregado ficará disponível aos estudantes para a realização do trabalho de campo.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label>Documento para os estudantes (PDF)</Label>
                      <Input
                        type="file"
                        accept="application/pdf"
                        onChange={e => setFieldworkFile(e.target.files?.[0] || null)}
                      />
                      {fieldworkFile && <p className="text-xs text-muted-foreground">Selecionado: {fieldworkFile.name}</p>}
                    </div>
                  </div>
                )}

                {/* Perguntas — apenas para testes */}
                {assessmentType === "test" && (
                  <QuestionBuilderList
                    questions={questions}
                    onChange={setQuestions}
                    defaultPoints={1}
                    subjectId={form.subjectId}
                  />
                )}

                <Button
                  onClick={() => createTest.mutate()}
                  disabled={!form.subjectId || createTest.isPending}
                  className="w-full gradient-accent text-white"
                >
                  {createTest.isPending ? "A criar avaliação..." : `Criar ${assessmentType === "fieldwork" ? "Trabalho de Campo" : `Teste ${assessmentNumber}`}`}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        }
      />

      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar avaliações...</p>}
        {!isLoading && (tests as any[]).length === 0 && (
          <Card>
            <CardContent className="p-8 text-center text-muted-foreground">
              Nenhuma avaliação criada ainda. Clique em "Nova Avaliação" para criar o Teste 1, Teste 2 ou Trabalho de Campo.
            </CardContent>
          </Card>
        )}
        {(tests as any[]).map((t: any) => (
          <Card key={t.id} className="hover:shadow-elevated transition-shadow">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h4 className="text-sm font-semibold">{t.title || t.name}</h4>
                    {t.assessment_type === "fieldwork" ? (
                      <Badge className="bg-blue-100 text-blue-700 border-0 text-[9px]">
                        <Upload className="h-3 w-3 mr-0.5" /> Ficheiro / Campo
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[9px]">
                        <FileText className="h-3 w-3 mr-0.5" /> {t.questionCount} {t.questionCount === 1 ? "pergunta" : "perguntas"}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t.subjects?.name || "Disciplina"} {t.duration_minutes ? `· ${t.duration_minutes} min` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {t.assessment_type !== "fieldwork" && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      onClick={() => setReviewTest(t)}
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" /> Respostas
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setExpandedTest(expandedTest === t.id ? null : t.id)}
                  >
                    {expandedTest === t.id ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive hover:bg-destructive/10"
                    onClick={() => {
                      if (confirm("Tem certeza que deseja eliminar esta avaliação?")) {
                        deleteTest.mutate(t.id);
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              {expandedTest === t.id && (
                <div className="mt-4 border-t pt-4">
                  {t.description && <p className="text-sm text-muted-foreground mb-3">{t.description}</p>}
                  {t.assessment_type === "fieldwork" ? (
                    <p className="text-sm text-blue-600">Os estudantes devem descarregar o guião e submeter o relatório em PDF.</p>
                  ) : (
                    <div className="space-y-3">
                      {(!t.questions || t.questions.length === 0) ? (
                        <p className="text-xs text-muted-foreground">Sem perguntas registadas para este teste.</p>
                      ) : (
                        t.questions.map((q: any, i: number) => (
                          <div key={q.id} className="p-3 rounded-lg bg-muted/50">
                            <div className="flex items-center justify-between mb-2">
                              <p className="text-sm font-medium">{i + 1}. {getQuestionText(q)}</p>
                              <div className="flex items-center gap-1.5">
                                <Badge variant="secondary" className="text-[10px]">
                                  {isOpenEndedQuestion(q) ? "Pergunta Aberta" : "Múltipla Escolha"}
                                </Badge>
                                <Badge variant="outline" className="text-[10px]">{q.points || 1} pt</Badge>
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
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <AssessmentAnswersReviewDialog
        open={!!reviewTest}
        onOpenChange={(isOpen) => {
          if (!isOpen) setReviewTest(null);
        }}
        test={reviewTest}
        onGraded={() => qc.invalidateQueries({ queryKey: ["prof-tests"] })}
      />
    </DashboardLayout>
  );
}
