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
import { Plus, Clock, Trash2, ChevronDown, ChevronUp, CheckCircle2, Upload, FileText, AlertCircle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

interface Option { text: string; isCorrect: boolean; }
interface Question { title: string; points: number; options: Option[]; }

export default function ProfessorTests() {
  const { user, roles } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [expandedTest, setExpandedTest] = useState<string | null>(null);
  const [assessmentType, setAssessmentType] = useState<"test" | "fieldwork">("test");
  const [assessmentNumber, setAssessmentNumber] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState({ title: "", description: "", subjectId: "", duration: "30", isSecure: false });
  const [questions, setQuestions] = useState<Question[]>([
    {
      title: "",
      points: 1,
      options: [
        { text: "", isCorrect: true },
        { text: "", isCorrect: false },
        { text: "", isCorrect: false },
        { text: "", isCorrect: false }
      ]
    }
  ]);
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
        .select("*, subjects(name), questions(id, title, points, question_options(id, text, is_correct))")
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

  const addQuestion = () => {
    setQuestions([
      ...questions,
      {
        title: "",
        points: 1,
        options: [
          { text: "", isCorrect: true },
          { text: "", isCorrect: false },
          { text: "", isCorrect: false },
          { text: "", isCorrect: false }
        ]
      }
    ]);
  };

  const removeQuestion = (index: number) => setQuestions(questions.filter((_, i) => i !== index));

  const updateQuestion = (index: number, field: string, value: any) => {
    const updated = [...questions];
    (updated[index] as any)[field] = value;
    setQuestions(updated);
  };

  const updateOption = (qIndex: number, oIndex: number, text: string) => {
    const updated = [...questions];
    updated[qIndex].options[oIndex].text = text;
    setQuestions(updated);
  };

  const setCorrectOption = (qIndex: number, oIndex: number) => {
    const updated = [...questions];
    updated[qIndex].options = updated[qIndex].options.map((o, i) => ({ ...o, isCorrect: i === oIndex }));
    setQuestions(updated);
  };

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

      // Validar opções de cada pergunta
      if (assessmentType === "test") {
        for (let i = 0; i < validQuestions.length; i++) {
          const q = validQuestions[i];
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
            points: q.points || 1,
            order_index: i,
          }).select().single();

          if (qErr) {
            console.error("Erro ao inserir pergunta:", qErr);
            throw new Error(`Erro ao salvar pergunta ${i + 1}: ${qErr.message}`);
          }

          for (let j = 0; j < q.options.length; j++) {
            const o = q.options[j];
            if (!o.text.trim()) continue;
            const { error: optErr } = await (supabase as any).from("question_options").insert({
              question_id: question.id,
              text: o.text.trim(),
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
      setForm({ title: "", description: "", subjectId: "", duration: "30", isSecure: false });
      setQuestions([
        {
          title: "",
          points: 1,
          options: [
            { text: "", isCorrect: true },
            { text: "", isCorrect: false },
            { text: "", isCorrect: false },
            { text: "", isCorrect: false }
          ]
        }
      ]);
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
                    📝 Teste 1
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAssessmentType("test"); setAssessmentNumber(2); }}
                    className={`p-3 rounded-lg border text-sm font-medium transition-colors ${assessmentType === "test" && assessmentNumber === 2 ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}
                  >
                    📝 Teste 2
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAssessmentType("fieldwork"); setAssessmentNumber(3); }}
                    className={`p-3 rounded-lg border text-sm font-medium transition-colors ${assessmentType === "fieldwork" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}
                  >
                    📋 Trabalho de Campo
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
                  <div className="border-t pt-4">
                    <div className="flex items-center justify-between mb-3">
                      <Label className="text-base font-semibold">Perguntas ({questions.length})</Label>
                      <Button type="button" variant="outline" size="sm" onClick={addQuestion} className="gap-1">
                        <Plus className="h-3 w-3" /> Adicionar Pergunta
                      </Button>
                    </div>
                    <div className="space-y-4">
                      {questions.map((q, qIndex) => (
                        <Card key={qIndex} className="border-primary/20">
                          <CardContent className="p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <Label className="text-sm font-medium">Pergunta {qIndex + 1}</Label>
                              {questions.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-destructive"
                                  onClick={() => removeQuestion(qIndex)}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              )}
                            </div>
                            <Input
                              value={q.title}
                              onChange={e => updateQuestion(qIndex, "title", e.target.value)}
                              placeholder="Escreve o enunciado da pergunta..."
                            />
                            <div className="flex items-center gap-2">
                              <Label className="text-xs whitespace-nowrap">Cotação (pontos)</Label>
                              <Input
                                type="number"
                                min="0.5"
                                step="0.5"
                                value={q.points}
                                onChange={e => updateQuestion(qIndex, "points", parseFloat(e.target.value) || 1)}
                                className="w-20 text-sm"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label className="text-xs text-muted-foreground">
                                Opções (clica no círculo verde para marcar a opção correta ✅)
                              </Label>
                              {q.options.map((o, oIndex) => (
                                <div key={oIndex} className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setCorrectOption(qIndex, oIndex)}
                                    className={`h-5 w-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${o.isCorrect ? "border-green-500 bg-green-500" : "border-gray-300"}`}
                                  >
                                    {o.isCorrect && <CheckCircle2 className="h-3 w-3 text-white" />}
                                  </button>
                                  <Input
                                    value={o.text}
                                    onChange={e => updateOption(qIndex, oIndex, e.target.value)}
                                    placeholder={`Opção ${oIndex + 1}`}
                                    className="text-sm"
                                  />
                                </div>
                              ))}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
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
                    <p className="text-sm text-blue-600">📋 Os estudantes devem descarregar o guião e submeter o relatório em PDF.</p>
                  ) : (
                    <div className="space-y-3">
                      {(!t.questions || t.questions.length === 0) ? (
                        <p className="text-xs text-muted-foreground">Sem perguntas registadas para este teste.</p>
                      ) : (
                        t.questions.map((q: any, i: number) => (
                          <div key={q.id} className="p-3 rounded-lg bg-muted/50">
                            <div className="flex items-center justify-between mb-2">
                              <p className="text-sm font-medium">{i + 1}. {q.title || q.question_text}</p>
                              <Badge variant="outline" className="text-[10px]">{q.points || 1} pt</Badge>
                            </div>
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
                                  <span>{o.text || o.option_text}</span>
                                </div>
                              ))}
                            </div>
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
    </DashboardLayout>
  );
}
