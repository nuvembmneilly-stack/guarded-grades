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
import { Plus, Clock, Trash2, ChevronDown, ChevronUp, CheckCircle2, Upload, FileText } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

interface Option { text: string; isCorrect: boolean; }
interface Question { title: string; points: number; options: Option[]; }

export default function ProfessorTests() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [expandedTest, setExpandedTest] = useState<string | null>(null);
  const [assessmentType, setAssessmentType] = useState<"test" | "fieldwork">("test");
  const [assessmentNumber, setAssessmentNumber] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState({ title: "", description: "", subjectId: "", duration: "30", isSecure: false });
  const [questions, setQuestions] = useState<Question[]>([{ title: "", points: 1, options: [{ text: "", isCorrect: true }, { text: "", isCorrect: false }, { text: "", isCorrect: false }, { text: "", isCorrect: false }] }]);
  const [fieldworkFile, setFieldworkFile] = useState<File | null>(null);

  const { data: subjects = [] } = useQuery({
    queryKey: ["prof-subjects-tests", user?.id],
    queryFn: async () => {
      const { data } = await (supabase as any).from("subjects").select("id, name").eq("professor_id", user!.id);
      return data || [];
    },
    enabled: !!user,
  });

  const { data: tests = [], isLoading } = useQuery({
    queryKey: ["prof-tests", user?.id],
    queryFn: async () => {
      const subIds = (subjects as any[]).map((s: any) => s.id);
      if (!subIds.length) return [];
      const { data } = await (supabase as any)
        .from("tests")
        .select("*, subjects(name), questions(id, title, points, question_options(id, text, is_correct))")
        .in("subject_id", subIds)
        .neq("test_type", "exam")
        .order("created_at", { ascending: false });
      return (data || []).map((t: any) => ({ ...t, questionCount: t.questions?.length || 0 }));
    },
    enabled: (subjects as any[]).length > 0,
  });

  const addQuestion = () => {
    setQuestions([...questions, { title: "", points: 1, options: [{ text: "", isCorrect: true }, { text: "", isCorrect: false }, { text: "", isCorrect: false }, { text: "", isCorrect: false }] }]);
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

  const getAssessmentLabel = (number: number, type: string) => {
    if (type === "fieldwork") return "📋 Avaliação 3 — Trabalho de Campo";
    if (number === 1) return "📝 Teste 1";
    if (number === 2) return "📝 Teste 2";
    return "📝 Teste";
  };

  const createTest = useMutation({
    mutationFn: async () => {
      if (assessmentType === "fieldwork" && !fieldworkFile) {
        throw new Error("Seleciona um ficheiro PDF para o trabalho de campo.");
      }

      const titleAuto = assessmentType === "fieldwork"
        ? `Avaliação 3 — Trabalho de Campo${form.title ? `: ${form.title}` : ""}`
        : `Teste ${assessmentNumber}${form.title ? `: ${form.title}` : ""}`;

      const { data: test, error } = await (supabase as any).from("tests").insert({
        title: titleAuto,
        description: form.description || null,
        subject_id: form.subjectId,
        duration_minutes: assessmentType === "fieldwork" ? null : parseInt(form.duration),
        is_secure: form.isSecure,
        test_type: assessmentType === "fieldwork" ? "fieldwork" : "test",
        assessment_number: assessmentNumber,
        assessment_type: assessmentType,
        created_by: user!.id,
      }).select().single();
      if (error) throw error;

      if (assessmentType === "fieldwork" && fieldworkFile) {
        const safeName = fieldworkFile.name.replace(/\s+/g, "_");
        const path = `${user!.id}/${test.id}/${Date.now()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from("materials").upload(path, fieldworkFile, {
          contentType: fieldworkFile.type || "application/pdf",
          upsert: false,
        });
        if (uploadError) throw uploadError;
        const { data: { publicUrl } } = supabase.storage.from("materials").getPublicUrl(path);
        const { error: docError } = await (supabase as any).from("assessment_documents").insert({
          test_id: test.id,
          file_name: fieldworkFile.name,
          file_url: publicUrl,
          uploaded_by: user!.id,
        });
        if (docError) throw docError;
      }

      if (assessmentType === "test") {
        for (let i = 0; i < questions.length; i++) {
          const q = questions[i];
          if (!q.title.trim()) continue;
          const { data: question, error: qErr } = await (supabase as any).from("questions").insert({
            test_id: test.id,
            question_text: q.title,
            points: q.points || 1,
            order_index: i,
          }).select().single();
          if (qErr) throw qErr;
          for (let j = 0; j < q.options.length; j++) {
            const o = q.options[j];
            if (!o.text.trim()) continue;
            await (supabase as any).from("question_options").insert({
              question_id: question.id,
              option_text: o.text,
              is_correct: o.isCorrect,
              order_index: j,
            });
          }
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prof-tests"] });
      setOpen(false);
      setForm({ title: "", description: "", subjectId: "", duration: "30", isSecure: false });
      setQuestions([{ title: "", points: 1, options: [{ text: "", isCorrect: true }, { text: "", isCorrect: false }, { text: "", isCorrect: false }, { text: "", isCorrect: false }] }]);
      setFieldworkFile(null);
      toast({ title: "Avaliação criada com sucesso!" });
    },
    onError: (e: any) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteTest = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("tests").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["prof-tests"] }); toast({ title: "Avaliação removida" }); },
  });

  return (
    <DashboardLayout role="professor">
      <PageHeader title="Avaliações" subtitle="Teste 1, Teste 2 e Trabalho de Campo" actions={
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button className="gap-2"><Plus className="h-4 w-4" /> Nova Avaliação</Button></DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Criar Avaliação</DialogTitle></DialogHeader>
            <div className="space-y-4">

              {/* Tipo de avaliação */}
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={() => { setAssessmentType("test"); setAssessmentNumber(1); }}
                  className={`p-3 rounded-lg border text-sm font-medium transition-colors ${assessmentType === "test" && assessmentNumber === 1 ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>
                  📝 Teste 1
                </button>
                <button type="button" onClick={() => { setAssessmentType("test"); setAssessmentNumber(2); }}
                  className={`p-3 rounded-lg border text-sm font-medium transition-colors ${assessmentType === "test" && assessmentNumber === 2 ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>
                  📝 Teste 2
                </button>
                <button type="button" onClick={() => { setAssessmentType("fieldwork"); setAssessmentNumber(3); }}
                  className={`p-3 rounded-lg border text-sm font-medium transition-colors ${assessmentType === "fieldwork" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>
                  📋 Trabalho de Campo
                </button>
              </div>

              <div><Label>Disciplina</Label>
                <Select value={form.subjectId} onValueChange={v => setForm(f => ({ ...f, subjectId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Selecionar disciplina" /></SelectTrigger>
                  <SelectContent>{(subjects as any[]).map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              <div><Label>Título (opcional)</Label><Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Ex: Matéria de Direito Civil" /></div>
              <div><Label>Descrição / Enunciado</Label><Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Instruções para os estudantes..." rows={3} /></div>

              {assessmentType === "test" && (
                <div className="grid grid-cols-2 gap-4">
                  <div><Label>Duração (minutos)</Label><Input type="number" value={form.duration} onChange={e => setForm(f => ({ ...f, duration: e.target.value }))} /></div>
                </div>
              )}

              {assessmentType === "fieldwork" && (
                <div className="space-y-2">
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center gap-2">
                    <Upload className="h-4 w-4 text-blue-600" />
                    <p className="text-xs text-blue-700">O documento PDF que uploadares ficará disponível aos estudantes para esta avaliação 3.</p>
                  </div>
                  <div className="space-y-2">
                    <Label>Documento para os estudantes (PDF)</Label>
                    <Input type="file" accept="application/pdf" onChange={e => setFieldworkFile(e.target.files?.[0] || null)} />
                    {fieldworkFile && <p className="text-xs text-muted-foreground">Selecionado: {fieldworkFile.name}</p>}
                  </div>
                </div>
              )}

              {/* Perguntas — apenas para testes */}
              {assessmentType === "test" && (
                <div className="border-t pt-4">
                  <div className="flex items-center justify-between mb-3">
                    <Label className="text-base font-semibold">Perguntas ({questions.length})</Label>
                    <Button type="button" variant="outline" size="sm" onClick={addQuestion} className="gap-1"><Plus className="h-3 w-3" /> Adicionar</Button>
                  </div>
                  <div className="space-y-4">
                    {questions.map((q, qIndex) => (
                      <Card key={qIndex} className="border-primary/20">
                        <CardContent className="p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <Label className="text-sm font-medium">Pergunta {qIndex + 1}</Label>
                            {questions.length > 1 && (
                              <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeQuestion(qIndex)}>
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            )}
                          </div>
                          <Input value={q.title} onChange={e => updateQuestion(qIndex, "title", e.target.value)} placeholder="Escreve a pergunta aqui..." />
                          <div className="flex items-center gap-2">
                            <Label className="text-xs whitespace-nowrap">Valor (pontos)</Label>
                            <Input type="number" min="0.5" step="0.5" value={q.points} onChange={e => updateQuestion(qIndex, "points", parseFloat(e.target.value) || 1)} className="w-20 text-sm" />
                          </div>
                          <div className="space-y-2">
                            <Label className="text-xs text-muted-foreground">Opções (clica no círculo para marcar a correcta ✅)</Label>
                            {q.options.map((o, oIndex) => (
                              <div key={oIndex} className="flex items-center gap-2">
                                <button type="button" onClick={() => setCorrectOption(qIndex, oIndex)} className={`h-5 w-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${o.isCorrect ? "border-green-500 bg-green-500" : "border-gray-300"}`}>
                                  {o.isCorrect && <CheckCircle2 className="h-3 w-3 text-white" />}
                                </button>
                                <Input value={o.text} onChange={e => updateOption(qIndex, oIndex, e.target.value)} placeholder={`Opção ${oIndex + 1}`} className="text-sm" />
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              <Button onClick={() => createTest.mutate()} disabled={!form.subjectId || createTest.isPending} className="w-full">
                {createTest.isPending ? "A criar..." : `Criar ${assessmentType === "fieldwork" ? "Trabalho de Campo" : `Teste ${assessmentNumber}`}`}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      } />

      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar...</p>}
        {!isLoading && (tests as any[]).length === 0 && (
          <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhuma avaliação criada.</CardContent></Card>
        )}
        {(tests as any[]).map((t: any) => (
          <Card key={t.id} className="hover:shadow-elevated transition-shadow">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h4 className="text-sm font-semibold">{t.title}</h4>
                    {t.assessment_type === "fieldwork" ? (
                      <Badge className="bg-blue-100 text-blue-700 border-0 text-[9px]"><Upload className="h-3 w-3 mr-0.5" /> Ficheiro</Badge>
                    ) : (
                      <Badge variant="outline" className="text-[9px]"><FileText className="h-3 w-3 mr-0.5" /> {t.questionCount} perguntas</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{t.subjects?.name} {t.duration_minutes ? `· ${t.duration_minutes} min` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setExpandedTest(expandedTest === t.id ? null : t.id)}>
                    {expandedTest === t.id ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => deleteTest.mutate(t.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              {expandedTest === t.id && (
                <div className="mt-4 border-t pt-4">
                  {t.description && <p className="text-sm text-muted-foreground mb-3">{t.description}</p>}
                  {t.assessment_type === "fieldwork" ? (
                    <p className="text-sm text-blue-600">📋 Os estudantes devem submeter um ficheiro como trabalho de campo.</p>
                  ) : (
                    <div className="space-y-3">
                      {t.questions?.map((q: any, i: number) => (
                        <div key={q.id} className="p-3 rounded-lg bg-muted/50">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-sm font-medium">{i + 1}. {q.question_text}</p>
                            <Badge variant="outline" className="text-[10px]">{q.points || 1} pt</Badge>
                          </div>
                          <div className="space-y-1">
                            {q.question_options?.map((o: any) => (
                              <div key={o.id} className={`text-xs flex items-center gap-2 p-1.5 rounded ${o.is_correct ? "text-green-700 bg-green-50" : "text-muted-foreground"}`}>
                                {o.is_correct ? <CheckCircle2 className="h-3 w-3 text-green-500" /> : <div className="h-3 w-3 rounded-full border border-gray-300" />}
                                {o.option_text}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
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