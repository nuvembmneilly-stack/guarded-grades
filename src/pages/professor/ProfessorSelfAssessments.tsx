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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Plus, ClipboardCheck, Users, Trash2, CheckCircle2, HelpCircle, Layers, Settings2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

interface QuestionOption {
  text: string;
  isCorrect: boolean;
}

interface QuestionItem {
  title: string;
  options: QuestionOption[];
}

export default function ProfessorSelfAssessments() {
  const { user, roles } = useAuth();
  const isAdmin = roles.includes("admin");
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [maxAttempts, setMaxAttempts] = useState("3");

  // Questions for creating new assessment
  const [questions, setQuestions] = useState<QuestionItem[]>([
    {
      title: "",
      options: [
        { text: "", isCorrect: true },
        { text: "", isCorrect: false },
        { text: "", isCorrect: false },
        { text: "", isCorrect: false },
      ],
    },
  ]);

  // Manage Questions of an existing assessment
  const [selectedAssessmentForQuestions, setSelectedAssessmentForQuestions] = useState<any>(null);
  const [manageQuestionsOpen, setManageQuestionsOpen] = useState(false);
  const [newQuestionText, setNewQuestionText] = useState("");
  const [newQuestionOptions, setNewQuestionOptions] = useState<QuestionOption[]>([
    { text: "", isCorrect: true },
    { text: "", isCorrect: false },
    { text: "", isCorrect: false },
    { text: "", isCorrect: false },
  ]);

  const { data: subjects = [] } = useQuery({
    queryKey: ["prof-subjects-sa", user?.id, isAdmin],
    queryFn: async () => {
      let query = supabase.from("subjects").select("id, name");
      if (!isAdmin) {
        query = query.eq("professor_id", user!.id);
      }
      const { data } = await query.order("name");
      return data || [];
    },
    enabled: !!user,
  });

  const { data: modules = [] } = useQuery({
    queryKey: ["prof-modules-sa", user?.id, isAdmin, subjects],
    queryFn: async () => {
      const subIds = subjects.map((s) => s.id);
      if (!subIds.length && !isAdmin) return [];
      let query = supabase.from("modules").select("id, title, subjects(name)");
      if (!isAdmin) {
        query = query.in("subject_id", subIds);
      }
      const { data } = await query;
      return data || [];
    },
    enabled: isAdmin || subjects.length > 0,
  });

  const { data: assessments = [], isLoading } = useQuery({
    queryKey: ["prof-self-assessments", user?.id, isAdmin, modules],
    queryFn: async () => {
      const modIds = modules.map((m: any) => m.id);
      if (!modIds.length && !isAdmin) return [];
      let query = supabase
        .from("self_assessments")
        .select("*, modules(title, subjects(name)), self_assessment_questions(id, question_text, order_index, self_assessment_options(id, option_text, is_correct, order_index)), self_assessment_attempts(id)")
        .order("created_at", { ascending: false });
      if (!isAdmin && modIds.length > 0) {
        query = query.in("module_id", modIds);
      }
      const { data } = await query;
      return data || [];
    },
    enabled: isAdmin || modules.length > 0,
  });

  // Question helpers for creation form
  const addQuestion = () => {
    setQuestions([
      ...questions,
      {
        title: "",
        options: [
          { text: "", isCorrect: true },
          { text: "", isCorrect: false },
          { text: "", isCorrect: false },
          { text: "", isCorrect: false },
        ],
      },
    ]);
  };

  const removeQuestion = (qIdx: number) => {
    if (questions.length <= 1) {
      toast.error("A autoavaliação deve ter pelo menos uma pergunta.");
      return;
    }
    setQuestions(questions.filter((_, i) => i !== qIdx));
  };

  const updateQuestionTitle = (qIdx: number, val: string) => {
    const updated = [...questions];
    updated[qIdx].title = val;
    setQuestions(updated);
  };

  const updateOptionText = (qIdx: number, oIdx: number, text: string) => {
    const updated = [...questions];
    updated[qIdx].options[oIdx].text = text;
    setQuestions(updated);
  };

  const setCorrectOption = (qIdx: number, oIdx: number) => {
    const updated = [...questions];
    updated[qIdx].options = updated[qIdx].options.map((o, idx) => ({
      ...o,
      isCorrect: idx === oIdx,
    }));
    setQuestions(updated);
  };

  const createAssessmentMutation = useMutation({
    mutationFn: async () => {
      // 1. Inserir cabeçalho da autoavaliação
      const { data: assessment, error } = await supabase
        .from("self_assessments")
        .insert({
          title,
          description: description || null,
          module_id: moduleId,
          max_attempts: parseInt(maxAttempts) || 3,
          created_by: user!.id,
        })
        .select()
        .single();

      if (error) throw error;

      // 2. Inserir perguntas e opções
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        if (!q.title.trim()) continue;

        const { data: questionData, error: qErr } = await (supabase as any)
          .from("self_assessment_questions")
          .insert({
            assessment_id: assessment.id,
            question_text: q.title,
            order_index: i,
          })
          .select()
          .single();

        if (qErr) throw qErr;

        // Inserir opções da pergunta
        for (let j = 0; j < q.options.length; j++) {
          const opt = q.options[j];
          if (!opt.text.trim()) continue;

          await (supabase as any).from("self_assessment_options").insert({
            question_id: questionData.id,
            option_text: opt.text,
            is_correct: opt.isCorrect,
            order_index: j,
          });
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prof-self-assessments"] });
      toast.success("Autoavaliação e perguntas criadas com sucesso!");
      setOpen(false);
      setTitle("");
      setDescription("");
      setModuleId("");
      setMaxAttempts("3");
      setQuestions([
        {
          title: "",
          options: [
            { text: "", isCorrect: true },
            { text: "", isCorrect: false },
            { text: "", isCorrect: false },
            { text: "", isCorrect: false },
          ],
        },
      ]);
    },
    onError: (e: any) => toast.error("Erro ao criar autoavaliação: " + (e?.message || "")),
  });

  const deleteAssessmentMutation = useMutation({
    mutationFn: async (assessmentId: string) => {
      const { error } = await supabase.from("self_assessments").delete().eq("id", assessmentId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prof-self-assessments"] });
      toast.success("Autoavaliação eliminada.");
    },
    onError: (e: any) => toast.error("Erro ao eliminar: " + (e?.message || "")),
  });

  // Adicionar pergunta em autoavaliação existente
  const addQuestionToExistingMutation = useMutation({
    mutationFn: async () => {
      if (!selectedAssessmentForQuestions) return;
      if (!newQuestionText.trim()) throw new Error("O enunciado da pergunta não pode estar vazio.");

      const currentOrder = selectedAssessmentForQuestions.self_assessment_questions?.length || 0;
      const { data: qData, error: qErr } = await (supabase as any)
        .from("self_assessment_questions")
        .insert({
          assessment_id: selectedAssessmentForQuestions.id,
          question_text: newQuestionText,
          order_index: currentOrder,
        })
        .select()
        .single();

      if (qErr) throw qErr;

      for (let j = 0; j < newQuestionOptions.length; j++) {
        const opt = newQuestionOptions[j];
        if (!opt.text.trim()) continue;
        await (supabase as any).from("self_assessment_options").insert({
          question_id: qData.id,
          option_text: opt.text,
          is_correct: opt.isCorrect,
          order_index: j,
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prof-self-assessments"] });
      toast.success("Pergunta adicionada à autoavaliação!");
      setNewQuestionText("");
      setNewQuestionOptions([
        { text: "", isCorrect: true },
        { text: "", isCorrect: false },
        { text: "", isCorrect: false },
        { text: "", isCorrect: false },
      ]);
    },
    onError: (e: any) => toast.error("Erro: " + (e?.message || "")),
  });

  const deleteQuestionMutation = useMutation({
    mutationFn: async (qId: string) => {
      const { error } = await (supabase as any).from("self_assessment_questions").delete().eq("id", qId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prof-self-assessments"] });
      toast.success("Pergunta removida.");
    },
  });

  return (
    <DashboardLayout role="professor">
      <PageHeader
        title="Autoavaliações"
        subtitle="Criar e gerir avaliações formativas com perguntas para os estudantes"
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2 shadow-sm">
                <Plus className="h-4 w-4" /> Nova Autoavaliação
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <ClipboardCheck className="h-5 w-5 text-secondary" />
                  Criar Autoavaliação com Questões
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-5 py-2">
                {/* Metadados Básicos */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Módulo</Label>
                    <Select value={moduleId} onValueChange={setModuleId}>
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="Selecionar módulo" />
                      </SelectTrigger>
                      <SelectContent>
                        {modules.map((m: any) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.title} ({(m as any).subjects?.name})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Máximo de Tentativas</Label>
                    <Input
                      type="number"
                      min="1"
                      max="10"
                      value={maxAttempts}
                      onChange={(e) => setMaxAttempts(e.target.value)}
                      className="h-9"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Título da Autoavaliação</Label>
                  <Input
                    placeholder="Ex: Autoavaliação do Módulo 1 — Conceitos Fundamentais"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="h-9"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Descrição / Instruções</Label>
                  <Textarea
                    placeholder="Orientações aos alunos para resolução desta autoavaliação..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                  />
                </div>

                {/* Seção de Questões */}
                <div className="border-t pt-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-heading font-semibold text-sm flex items-center gap-1.5">
                        <HelpCircle className="h-4 w-4 text-primary" />
                        Questões de Escolha Múltipla ({questions.length})
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Adiciona perguntas e marca a alternativa correta em cada uma.
                      </p>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={addQuestion} className="gap-1.5 text-xs">
                      <Plus className="h-3.5 w-3.5" /> Adicionar Pergunta
                    </Button>
                  </div>

                  <div className="space-y-4">
                    {questions.map((q, qIdx) => (
                      <Card key={qIdx} className="border bg-muted/20">
                        <CardContent className="p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                              Questão {qIdx + 1}
                            </span>
                            {questions.length > 1 && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => removeQuestion(qIdx)}
                                className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>

                          <div className="space-y-1">
                            <Label className="text-xs">Enunciado da Pergunta</Label>
                            <Input
                              placeholder={`Ex: Qual é a função principal de...?`}
                              value={q.title}
                              onChange={(e) => updateQuestionTitle(qIdx, e.target.value)}
                              className="h-9 bg-background"
                            />
                          </div>

                          {/* Opções */}
                          <div className="space-y-2 pt-1">
                            <Label className="text-[11px] text-muted-foreground">
                              Opções de resposta (marca a bolinha verde da correta):
                            </Label>
                            {q.options.map((opt, oIdx) => (
                              <div key={oIdx} className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setCorrectOption(qIdx, oIdx)}
                                  className={`h-6 w-6 rounded-full flex items-center justify-center text-xs shrink-0 transition-colors ${
                                    opt.isCorrect
                                      ? "bg-emerald-600 text-white shadow-sm"
                                      : "border-2 border-slate-300 text-transparent hover:border-emerald-500"
                                  }`}
                                  title={opt.isCorrect ? "Opção correta" : "Marcar como correta"}
                                >
                                  ✓
                                </button>
                                <Input
                                  placeholder={`Opção ${String.fromCharCode(65 + oIdx)}...`}
                                  value={opt.text}
                                  onChange={(e) => updateOptionText(qIdx, oIdx, e.target.value)}
                                  className={`h-8 text-xs bg-background ${
                                    opt.isCorrect ? "border-emerald-500 ring-1 ring-emerald-500/20" : ""
                                  }`}
                                />
                                {opt.isCorrect && (
                                  <Badge className="bg-emerald-100 text-emerald-800 border-0 text-[10px] shrink-0">
                                    Correta
                                  </Badge>
                                )}
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>

                <Button
                  onClick={() => createAssessmentMutation.mutate()}
                  disabled={!title || !moduleId || createAssessmentMutation.isPending}
                  className="w-full mt-4"
                >
                  {createAssessmentMutation.isPending ? "A criar autoavaliação..." : "Criar Autoavaliação e Questões"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        }
      />

      {/* Lista de Autoavaliações */}
      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar autoavaliações...</p>}
        {!isLoading && assessments.length === 0 && (
          <Card>
            <CardContent className="p-8 text-center text-muted-foreground">
              <ClipboardCheck className="h-10 w-10 mx-auto opacity-30 mb-2" />
              <p className="text-sm">Nenhuma autoavaliação criada de momento.</p>
            </CardContent>
          </Card>
        )}

        {assessments.map((a: any) => {
          const qCount = a.self_assessment_questions?.length || 0;
          return (
            <Card key={a.id} className="hover:shadow-elevated transition-shadow">
              <CardContent className="p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="h-10 w-10 rounded-lg bg-secondary/10 flex items-center justify-center shrink-0 mt-0.5">
                      <ClipboardCheck className="h-5 w-5 text-secondary" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-semibold">{a.title}</h4>
                        <Badge variant={qCount > 0 ? "secondary" : "destructive"} className="text-[10px]">
                          {qCount} {qCount === 1 ? "questão" : "questões"}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {(a as any).modules?.subjects?.name} · {(a as any).modules?.title}
                      </p>
                      {a.description && <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{a.description}</p>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <Badge variant="outline" className="text-[10px] gap-1">
                      <Users className="h-3 w-3" /> {a.self_assessment_attempts?.length || 0} tentativas
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      Máx. {a.max_attempts}x
                    </Badge>

                    {/* Botão Gerir Questões */}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedAssessmentForQuestions(a);
                        setManageQuestionsOpen(true);
                      }}
                      className="gap-1.5 text-xs h-8"
                    >
                      <Settings2 className="h-3.5 w-3.5 text-primary" /> Gerir Questões
                    </Button>

                    {/* Botão Eliminar */}
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Eliminar Autoavaliação?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Esta ação irá remover permanentemente a autoavaliação "{a.title}", suas questões e todas as tentativas dos alunos.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => deleteAssessmentMutation.mutate(a.id)}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            Eliminar
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Modal Gerir Questões de Autoavaliação Existente */}
      <Dialog open={manageQuestionsOpen} onOpenChange={setManageQuestionsOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-secondary" />
              Questões de: {selectedAssessmentForQuestions?.title}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Lista de Questões Existentes */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Questões Cadastradas (
                {selectedAssessmentForQuestions?.self_assessment_questions?.length || 0})
              </h4>

              {(!selectedAssessmentForQuestions?.self_assessment_questions ||
                selectedAssessmentForQuestions.self_assessment_questions.length === 0) && (
                <p className="text-xs text-muted-foreground p-3 border rounded-lg text-center bg-muted/20">
                  Nenhuma questão cadastrada. Adiciona a primeira pergunta abaixo.
                </p>
              )}

              {selectedAssessmentForQuestions?.self_assessment_questions?.map((q: any, idx: number) => (
                <div key={q.id} className="p-3 border rounded-lg bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-primary">Questão {idx + 1}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteQuestionMutation.mutate(q.id)}
                      className="h-6 w-6 p-0 text-destructive"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                  <p className="text-xs font-medium">{q.question_text}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    {q.self_assessment_options?.map((opt: any) => (
                      <div
                        key={opt.id}
                        className={`text-[11px] p-1.5 rounded flex items-center justify-between ${
                          opt.is_correct ? "bg-emerald-50 text-emerald-800 font-semibold border border-emerald-300" : "bg-background text-muted-foreground border"
                        }`}
                      >
                        <span>{opt.option_text}</span>
                        {opt.is_correct && <span className="text-[10px]">✓ Correta</span>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Adicionar Nova Pergunta */}
            <div className="border-t pt-4 space-y-3">
              <h4 className="text-xs font-bold flex items-center gap-1.5">
                <Plus className="h-4 w-4 text-emerald-600" /> Adicionar Nova Questão a Esta Autoavaliação
              </h4>

              <div className="space-y-1">
                <Label className="text-xs">Enunciado da Nova Questão</Label>
                <Input
                  placeholder="Escreve o enunciado da pergunta..."
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-[11px] text-muted-foreground">
                  Opções de resposta (marca a bolinha verde na correta):
                </Label>
                {newQuestionOptions.map((opt, oIdx) => (
                  <div key={oIdx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const updated = newQuestionOptions.map((o, i) => ({
                          ...o,
                          isCorrect: i === oIdx,
                        }));
                        setNewQuestionOptions(updated);
                      }}
                      className={`h-5 w-5 rounded-full flex items-center justify-center text-[10px] shrink-0 ${
                        opt.isCorrect
                          ? "bg-emerald-600 text-white"
                          : "border-2 border-slate-300 text-transparent hover:border-emerald-500"
                      }`}
                    >
                      ✓
                    </button>
                    <Input
                      placeholder={`Opção ${String.fromCharCode(65 + oIdx)}...`}
                      value={opt.text}
                      onChange={(e) => {
                        const updated = [...newQuestionOptions];
                        updated[oIdx].text = e.target.value;
                        setNewQuestionOptions(updated);
                      }}
                      className="h-7 text-xs bg-background"
                    />
                  </div>
                ))}
              </div>

              <Button
                size="sm"
                onClick={() => addQuestionToExistingMutation.mutate()}
                disabled={!newQuestionText.trim() || addQuestionToExistingMutation.isPending}
                className="w-full text-xs"
              >
                {addQuestionToExistingMutation.isPending ? "A guardar pergunta..." : "Guardar Pergunta"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
