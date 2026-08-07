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
import { Plus, Clock, Shield, Trash2, ChevronDown, ChevronUp, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

interface Option { text: string; isCorrect: boolean; }
interface Question { title: string; points: number; options: Option[]; }

export default function ProfessorExams() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [expandedExam, setExpandedExam] = useState<string | null>(null);
  const [examType, setExamType] = useState<"exam" | "retake" | "external">("exam");
  const [form, setForm] = useState({ title: "", description: "", subjectId: "", duration: "120", startDate: "", endDate: "" });
  const [questions, setQuestions] = useState<Question[]>([{ title: "", points: 2, options: [{ text: "", isCorrect: true }, { text: "", isCorrect: false }, { text: "", isCorrect: false }, { text: "", isCorrect: false }] }]);

  const { data: subjects = [] } = useQuery({
    queryKey: ["prof-subjects-exams", user?.id],
    queryFn: async () => {
      const { data } = await (supabase as any).from("subjects").select("id, name").eq("professor_id", user!.id);
      return data || [];
    },
    enabled: !!user,
  });

  const { data: exams = [], isLoading } = useQuery({
    queryKey: ["prof-exams", user?.id],
    queryFn: async () => {
      const subIds = (subjects as any[]).map((s: any) => s.id);
      if (!subIds.length) return [];
      const { data } = await (supabase as any)
        .from("tests")
        .select("*, subjects(name), questions(id, title, points, question_options(id, text, is_correct))")
        .in("subject_id", subIds)
        .eq("test_type", "exam")
        .order("created_at", { ascending: false });
      return (data || []).map((e: any) => ({ ...e, questionCount: e.questions?.length || 0 }));
    },
    enabled: (subjects as any[]).length > 0,
  });

  const addQuestion = () => {
    setQuestions([...questions, { title: "", points: 2, options: [{ text: "", isCorrect: true }, { text: "", isCorrect: false }, { text: "", isCorrect: false }, { text: "", isCorrect: false }] }]);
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

  const getExamTypeLabel = (type: string) => {
    if (type === "retake") return "🔄 Recorrência";
    if (type === "external") return "🌍 Externo";
    return "📄 Normal";
  };

  const getExamTypeBadgeColor = (type: string) => {
    if (type === "retake") return "bg-orange-100 text-orange-700";
    if (type === "external") return "bg-purple-100 text-purple-700";
    return "bg-blue-100 text-blue-700";
  };

  const createExam = useMutation({
    mutationFn: async () => {
      const titleAuto = examType === "retake"
        ? `Exame de Recorrência${form.title ? ` — ${form.title}` : ""}`
        : examType === "external"
          ? `Exame Externo${form.title ? ` — ${form.title}` : ""}`
          : `Exame Normal${form.title ? ` — ${form.title}` : ""}`;

      const { data: exam, error } = await (supabase as any).from("tests").insert({
        title: titleAuto,
        description: form.description || null,
        subject_id: form.subjectId,
        duration_minutes: parseInt(form.duration),
        is_secure: true,
        test_type: "exam",
        assessment_type: examType,
        created_by: user!.id,
        start_date: form.startDate || null,
        end_date: form.endDate || null,
      }).select().single();
      if (error) throw error;

      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        if (!q.title.trim()) continue;
        const { data: question, error: qErr } = await (supabase as any).from("questions").insert({
          test_id: exam.id,
          question_text: q.title,
          points: q.points || 2,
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
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prof-exams"] });
      setOpen(false);
      setForm({ title: "", description: "", subjectId: "", duration: "120", startDate: "", endDate: "" });
      setQuestions([{ title: "", points: 2, options: [{ text: "", isCorrect: true }, { text: "", isCorrect: false }, { text: "", isCorrect: false }, { text: "", isCorrect: false }] }]);
      toast({ title: "Exame criado com sucesso!" });
    },
    onError: (e: any) => toast({ title: "Erro", description: e.message, variant: "destructive" }),
  });

  const deleteExam = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("tests").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["prof-exams"] }); toast({ title: "Exame eliminado" }); },
  });

  const getStatus = (e: any) => {
    const now = new Date();
    if (e.end_date && new Date(e.end_date) < now) return "Concluído";
    if (e.start_date && new Date(e.start_date) > now) return "Agendado";
    if (e.start_date && e.end_date) return "Em curso";
    return "Rascunho";
  };

  return (
    <DashboardLayout role="professor">
      <PageHeader title="Exames" subtitle="Exame Normal, Recorrência e Externo" actions={
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button className="gap-2"><Plus className="h-4 w-4" /> Novo Exame</Button></DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Criar Exame</DialogTitle></DialogHeader>
            <div className="space-y-4">

              {/* Tipo de exame */}
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={() => setExamType("exam")}
                  className={`p-3 rounded-lg border text-sm font-medium transition-colors ${examType === "exam" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>
                  📄 Normal
                </button>
                <button type="button" onClick={() => setExamType("retake")}
                  className={`p-3 rounded-lg border text-sm font-medium transition-colors ${examType === "retake" ? "border-orange-500 bg-orange-50 text-orange-700" : "hover:bg-muted"}`}>
                  🔄 Recorrência
                </button>
                <button type="button" onClick={() => setExamType("external")}
                  className={`p-3 rounded-lg border text-sm font-medium transition-colors ${examType === "external" ? "border-purple-500 bg-purple-50 text-purple-700" : "hover:bg-muted"}`}>
                  🌍 Externo
                </button>
              </div>

              <div><Label>Disciplina</Label>
                <Select value={form.subjectId} onValueChange={v => setForm(f => ({ ...f, subjectId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Selecionar disciplina" /></SelectTrigger>
                  <SelectContent>{(subjects as any[]).map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              <div><Label>Título (opcional)</Label><Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Ex: Direito Constitucional" /></div>
              <div><Label>Descrição</Label><Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} /></div>

              <div className="grid grid-cols-3 gap-4">
                <div><Label>Duração (min)</Label><Input type="number" value={form.duration} onChange={e => setForm(f => ({ ...f, duration: e.target.value }))} /></div>
                <div><Label>Data início</Label><Input type="datetime-local" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} /></div>
                <div><Label>Data fim</Label><Input type="datetime-local" value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} /></div>
              </div>

              <div className="bg-green-50 border border-green-200 rounded-lg p-3 flex items-center gap-2">
                <Shield className="h-4 w-4 text-green-600" />
                <p className="text-xs text-green-700">Todos os exames têm <strong>anti-cola activado</strong> (webcam + bloqueio + detecção de saída)</p>
              </div>

              {/* Perguntas */}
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
                        <Input value={q.title} onChange={e => updateQuestion(qIndex, "title", e.target.value)} placeholder="Escreve a pergunta..." />
                        <div className="flex items-center gap-2">
                          <Label className="text-xs whitespace-nowrap">Valor (pontos)</Label>
                          <Input type="number" min="0.5" step="0.5" value={q.points} onChange={e => updateQuestion(qIndex, "points", parseFloat(e.target.value) || 2)} className="w-20 text-sm" />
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

              <Button onClick={() => createExam.mutate()} disabled={!form.subjectId || createExam.isPending} className="w-full">
                {createExam.isPending ? "A criar..." : `Criar ${examType === "retake" ? "Exame de Recorrência" : examType === "external" ? "Exame Externo" : "Exame Normal"}`}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      } />

      <div className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">A carregar...</p>}
        {!isLoading && (exams as any[]).length === 0 && (
          <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum exame criado.</CardContent></Card>
        )}
        {(exams as any[]).map((e: any) => {
          const status = getStatus(e);
          return (
            <Card key={e.id} className="hover:shadow-elevated transition-shadow">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="text-sm font-semibold">{e.title}</h4>
                      <Badge className={`${getExamTypeBadgeColor(e.assessment_type)} border-0 text-[9px]`}>
                        {getExamTypeLabel(e.assessment_type)}
                      </Badge>
                      <Badge className="bg-green-100 text-green-700 border-0 text-[9px]">
                        <Shield className="h-3 w-3 mr-0.5" /> Anti-Cola
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{e.subjects?.name} · {e.questionCount} perguntas · {e.duration_minutes} min</p>
                    {e.start_date && <p className="text-xs text-muted-foreground mt-0.5">📅 {new Date(e.start_date).toLocaleString("pt-PT")}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={status === "Agendado" ? "default" : status === "Concluído" ? "outline" : "secondary"} className="text-[10px]">{status}</Badge>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setExpandedExam(expandedExam === e.id ? null : e.id)}>
                      {expandedExam === e.id ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => deleteExam.mutate(e.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                {expandedExam === e.id && (
                  <div className="mt-4 space-y-3 border-t pt-4">
                    {e.description && <p className="text-sm text-muted-foreground mb-2">{e.description}</p>}
                    {e.questions?.map((q: any, i: number) => (
                      <div key={q.id} className="p-3 rounded-lg bg-muted/50">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-sm font-medium">{i + 1}. {q.question_text}</p>
                          <Badge variant="outline" className="text-[10px]">{q.points || 2} pt</Badge>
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
              </CardContent>
            </Card>
          );
        })}
      </div>
    </DashboardLayout>
  );
}